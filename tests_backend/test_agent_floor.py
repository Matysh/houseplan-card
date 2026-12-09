"""Floor draft geometry and the Home Assistant service/preview handoff."""
import json
from pathlib import Path
from urllib.parse import urlsplit

import pytest

# Home Assistant is required by the whole module (#436).
pytest.importorskip("homeassistant")

from homeassistant.core import Context
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import llm
from homeassistant.helpers.service import async_get_all_descriptions

from custom_components.houseplan.agent_floor import _drafts
from custom_components.houseplan.core.import_export import ImportFailure, parse_document
from tests_backend.test_ha_backup_archive import http_user, setup  # noqa: F401
from tests_backend.test_ha_house_transfer import ws_request


@pytest.fixture(autouse=True)
def _enable_custom(enable_custom_integrations):
    yield


@pytest.fixture
def sketch():
    path = Path(__file__).parents[1] / "custom_components/houseplan/skills/houseplan-floor/SKILL.md"
    return json.loads(path.read_text(encoding="utf-8").split("```json\n", 1)[1].split("```", 1)[0])


def test_agent_floor_action_and_option_have_localized_descriptions():
    integration = Path(__file__).parents[1] / "custom_components/houseplan"
    for path in [integration / "strings.json", *sorted((integration / "translations").glob("*.json"))]:
        copy = json.loads(path.read_text(encoding="utf-8"))
        action = copy["services"]["preview_floor"]
        assert action["name"] and action["description"] and action["fields"]["draft_json"]["description"]
        skill = copy["services"]["get_floor_skill"]
        assert skill["name"] and "houseplan.preview_floor" in skill["description"]
        assert "houseplan.get_floor_skill" in action["description"]
        assert copy["options"]["step"]["init"]["data"]["agent_floor"]


def test_compiles_exact_room_and_hosted_door(sketch):
    document = parse_document(json.dumps(sketch).encode())
    space = document["payload"]["config"]["spaces"][0]
    assert document["kind"] == "space" and space["cell_cm"] == 1
    assert {tuple(node["p"]) for node in space["plan_graph"]["nodes"]} == {
        ("l", "0", "0"), ("l", "0", "320"), ("l", "400", "0"), ("l", "400", "320"),
    }
    assert len(space["rooms"]) == 1
    assert space["openings"][0]["host"]["tq"] == ["9", "40"]
    assert space["openings"][0]["angle"] == 0


@pytest.mark.parametrize(("damage", "code", "item"), [
    ("open", "open_room_cycle", "living"),
    ("tee", "unsplit_wall_junction", "branch"),
    ("wall", "overlapping_walls", "duplicate"),
    ("room", "overlapping_rooms", "second"),
    ("opening", "draft_opening_outside_or_overlap", "entry"),
])
def test_reports_actionable_geometry_failure(sketch, damage, code, item):
    if damage == "open":
        sketch["rooms"][0]["boundary"].pop()
    elif damage == "tee":
        sketch["walls"].append({"id": "branch", "a": [20, 0], "b": [20, 40], "thickness_cm": 12})
    elif damage == "wall":
        sketch["walls"].append({**sketch["walls"][0], "id": "duplicate"})
    elif damage == "room":
        sketch["rooms"].append({**sketch["rooms"][0], "id": "second"})
    else:
        sketch["openings"][0]["width_cm"] = 300
    with pytest.raises(ImportFailure) as fail:
        parse_document(json.dumps(sketch).encode())
    assert (fail.value.code, fail.value.reason) == (code, item)


async def test_real_ha_action_and_llm_draft_open_into_existing_import(hass, hass_client, sketch):
    entry, runtime = await setup(hass)
    descriptions = await async_get_all_descriptions(hass)
    assert descriptions["houseplan"]["preview_floor"]["fields"]["draft_json"]["required"]
    assert descriptions["houseplan"]["get_floor_skill"]["description"]
    agent, _ = await http_user(hass, hass_client)
    user, browser = await http_user(hass, hass_client, admin=False)
    agent_context = Context(user_id=agent.id)
    data = {"draft_json": json.dumps(sketch)}

    async def call(context):
        return await hass.services.async_call(
            "houseplan", "preview_floor", data, blocking=True, return_response=True, context=context,
        )

    async def get_skill(context):
        return await hass.services.async_call(
            "houseplan", "get_floor_skill", {}, blocking=True, return_response=True, context=context,
        )

    assert await call(agent_context) == {"error": "agent_floor_disabled"}
    assert await get_skill(agent_context) == {"error": "agent_floor_disabled"}
    hass.config_entries.async_update_entry(entry, options={"agent_floor": True, "admin_only": False})
    await hass.async_block_till_done()
    with pytest.raises(Unauthorized):
        await call(Context(user_id=user.id))
    with pytest.raises(Unauthorized):
        await get_skill(Context(user_id=user.id))
    assert await get_skill(Context()) == {"error": "unauthorized"}
    llm_context = llm.LLMContext(platform="test", context=agent_context,
                                 language="en", assistant="test", device_id=None)
    api = await llm.async_get_api(hass, "houseplan", llm_context)
    tools = {tool.name: tool for tool in api.tools}
    tool = tools["houseplan_preview_floor"]
    skill_tool = tools["houseplan_get_floor_skill"]
    assert skill_tool.name in tool.description
    skill_input = llm.ToolInput(tool_name=skill_tool.name, tool_args={})
    config_without_drafts = await runtime.config_store.async_load()
    via_tool = await skill_tool.async_call(hass, skill_input, llm_context)
    via_service = await get_skill(agent_context)
    assert getattr(via_tool, "data", via_tool) == via_service
    assert via_service["format"] == sketch["format"] and via_service["version"] == sketch["version"]
    example = via_service["skill_markdown"].split(chr(96) * 3 + "json\n", 1)[1].split(chr(96) * 3, 1)[0]
    assert json.loads(example) == sketch
    assert not _drafts(hass).rows
    assert config_without_drafts == await runtime.config_store.async_load()

    native_service = await call(agent_context)
    tool_input = llm.ToolInput(tool_name=tool.name, tool_args=tool.parameters(data))
    llm_result = await tool.async_call(hass, tool_input, llm_context)
    llm_result = getattr(llm_result, "data", llm_result)
    assert native_service["preview_path"] != llm_result["preview_path"]
    before = await runtime.config_store.async_load()
    for result in (native_service, llm_result):
        code = urlsplit(result["preview_path"]).fragment.removeprefix("hp-draft=")
        downloaded = await browser.post("/api/houseplan/agent-floor/resolve", data=code)
        assert downloaded.status == 200 and downloaded.headers["Cache-Control"] == "no-store"
        source = await downloaded.read()
        assert json.loads(source) == sketch
        prepared = await browser.post("/api/houseplan/import/preview", data=source,
                                      headers={"Content-Type": "application/json"})
        assert prepared.status == 200, await prepared.text()
        reply = await prepared.json()
        assert reply["preview"]["agent_floor"]["title"] == sketch["title"]
    assert before == await runtime.config_store.async_load()
    applied = await ws_request(browser, {"type": "houseplan/import/apply", "token": reply["token"],
                               "expected_config_rev": reply["expected_config_rev"],
                               "expected_layout_rev": reply["expected_layout_rev"]})
    assert applied["ok"]
    state = await runtime.config_store.async_load()
    saved = next(space for space in state["config"]["spaces"] if space["id"] == applied["space_id"])
    assert saved["title"] == sketch["title"]
    assert len(saved["plan_graph"]["edges"]) == len(sketch["walls"])

    row = _drafts(hass).rows[code]
    _drafts(hass).rows[code] = (0, row[1])
    expired = await browser.post("/api/houseplan/agent-floor/resolve", data=code)
    assert expired.status == 404
    hass.config_entries.async_update_entry(entry, options={"agent_floor": False})
    await hass.async_block_till_done()
    assert not _drafts(hass).rows
    assert await get_skill(agent_context) == {"error": "agent_floor_disabled"}
    disabled_skill = await skill_tool.async_call(hass, skill_input, llm_context)
    assert getattr(disabled_skill, "data", disabled_skill) == {"error": "agent_floor_disabled"}
    assert (await tool.async_call(hass, tool_input, llm_context)) == {
        "error": "agent_floor_disabled",
    }

