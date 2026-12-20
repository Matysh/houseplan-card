/**
 * Страница /convert: интерфейс конвертера (#446).
 *
 * Вся конверсия идёт здесь, в браузере. Ни одного сетевого вызова на этой
 * странице нет и быть не должно: план дома — приватные данные, а сама страница
 * живёт на хосте, который по нашему описанию расходный и потенциально
 * враждебный. Отсутствие `fetch`/`XMLHttpRequest`/`WebSocket`/`sendBeacon`
 * проверяется тестом по собранному артефакту, а не обещанием в тексте.
 *
 * Отчёт показывается ДО скачивания — это требование задачи, а не украшение:
 * человек должен узнать про спрямлённую дугу и непривязанную дверь заранее, а
 * не искать их потом в плане из сотен объектов.
 */
import { readSh3d } from '../sh3d.mjs';
import { ConvertError, MIN_HOUSEPLAN, convertHome } from '../convert.mjs';
import { convertEasy, TOOL_VERSION } from '../easy.mjs';
import { MAX_EASY_BYTES } from '../easy-read.mjs';
import { convertPicture } from '../picture.mjs';
import { EXTRA_TEXT } from './extra-text.mjs';
import { IFC_TEXT } from './ifc-text.mjs';
import { ifcController, ifcPreview } from './ifc-ui.mjs';
import { DEFAULT_DOWNLOAD_TARGET, DOWNLOAD_TARGETS, documentForDownload } from '../output.mjs';
export { convertIfc } from '../ifc.mjs';
export { IFC_WORKER_SOURCE } from './ifc-worker.generated.mjs';
export { convertHome, readSh3d, convertEasy, convertPicture };

const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** Словари вынесены в экспорт: полноту ключей проверяет тест страницы. */
export const TEXT = {
  ru: {
    'page.title': 'Конвертер Sweet Home 3D → House Plan',
    'page.lead': 'Файл плана из Sweet Home 3D превращается в документ импорта House Plan — по одному на этаж.',
    'page.privacy': 'Конверсия идёт в вашем браузере. Файл никуда не загружается: страница не делает ни одного сетевого запроса.',
    'page.requires': `Требуется House Plan ${MIN_HOUSEPLAN} или новее.`,
    'drop.title': 'Перетащите сюда файл .sh3d',
    'drop.or': 'или',
    'drop.button': 'Выбрать файл',
    'drop.hint': 'Ничего не уходит с вашего компьютера',
    'busy': 'Читаю файл…',
    'result.title': 'Что получилось',
    'result.download': 'Скачать этаж',
    'result.rooms': 'комнат',
    'result.walls': 'стен',
    'result.openings': 'проёмов',
    'output.target': 'Версия House Plan',
    'output.compatible': 'Совместимый файл для 1.84.0 и новее',
    'output.current': 'Новые координаты — только для House Plan с их поддержкой',
    'scale.easy': 'Сантиметров на единицу Easy Floorplan (необязательно)',
    'scale.picture': 'Длина длинной стороны изображения, см (необязательно)',
    'scale.hint': 'Укажите реальный размер до конвертации. Если изменили поле, выберите файл снова или повторите конвертацию текста.',
    'code.output_compatible_bounds': 'Этаж не помещается в пределы старых версий. Выберите вариант «Новые координаты» или уменьшите исходный план.',
    'code.scale_invalid': 'Масштаб должен быть положительным числом.',
    'result.skipped': 'этаж пропущен: комнат нет',
    'result.notes': 'На что посмотреть после импорта',
    'howto.title': 'Как импортировать',
    'howto.1': 'Откройте карточку House Plan → Общие настройки → Резервная копия и перенос.',
    'howto.2': 'Выберите импорт и укажите скачанный файл: House Plan покажет предпросмотр и ничего не запишет до подтверждения.',
    'howto.3': 'Этаж добавится рядом с существующими пространствами. Привязку комнат к областям Home Assistant и расстановку устройств сделайте в редакторе — в файле их нет.',
    'error.title': 'Не получилось',
    'error.retry': 'Выбрать другой файл',
    'back': 'На главную',
    'note.vertices_snapped': 'Вершины комнат выровнены по осевым линиям стен: {count}. Sweet Home 3D обводит комнаты по внутренним граням, иначе общая стена превратилась бы в две.',
    'note.curved_wall_straightened': 'Круглых стен спрямлено: {count}. Дуг в House Plan нет.',
    'note.thickness_clamped': 'Стен толще {limit} см обрезано до предела: {count}.',
    'note.edge_without_wall': 'Границ без стены: {count}. Такая граница останется открытой — стены в файле там не было.',
    'note.opening_unhosted': 'Проём не привязался ни к одной стене и не перенесён: {id}.',
    'note.opening_shortened': 'Проём шире стены и обрезан до неё: {id}.',
    'note.opening_without_width': 'Проём без ширины пропущен: {id}.',
    'note.room_without_polygon': 'Комната без контура пропущена: {id}.',
    'note.room_collapsed': 'Контур комнаты рассыпался после выравнивания и пропущен: {id}.',
    'note.level_without_rooms': 'Этаж «{title}» пропущен: в нём нет ни одной комнаты. House Plan строит геометрию по комнатам — нарисуйте их в Sweet Home 3D.',
    'note.furniture_dropped': 'Мебель, материалы, свет и камеры не переносятся: House Plan — живая карта дома, а не редактор интерьера.',
    'code.not_zip': 'Это не файл Sweet Home 3D: архив не читается.',
    'code.entry_missing': 'В архиве нет Home.xml. Пересохраните план в Sweet Home 3D 5.3 или новее.',
    'code.encrypted': 'Архив защищён паролем.',
    'code.zip64': 'Такой архив (zip64) не поддерживается.',
    'code.entry_too_large': 'Файл слишком большой.',
    'code.entity_declaration': 'В файле объявлены XML-сущности — такой файл не читается.',
    'code.entity_reference': 'В файле есть неизвестная XML-сущность.',
    'code.nothing_to_convert': 'В плане нет ни одной комнаты. House Plan строит геометрию по комнатам: нарисуйте их в Sweet Home 3D и сохраните файл заново.',
    'code.room_too_complex': 'Слишком сложный контур комнаты.',
    'code.unit_not_metric': 'План сохранён не в метрических единицах.',
    'code.file_too_large': 'Файл больше 64 МБ.',
    'code.unknown': 'Неизвестная ошибка чтения файла.',
  },
  en: {
    'page.title': 'Sweet Home 3D → House Plan converter',
    'page.lead': 'Turns a Sweet Home 3D file into House Plan import documents — one per level.',
    'page.privacy': 'The conversion runs in your browser. The file is never uploaded: this page makes no network requests at all.',
    'page.requires': `Requires House Plan ${MIN_HOUSEPLAN} or newer.`,
    'drop.title': 'Drop a .sh3d file here',
    'drop.or': 'or',
    'drop.button': 'Choose a file',
    'drop.hint': 'Nothing leaves your computer',
    'busy': 'Reading the file…',
    'result.title': 'What came out',
    'result.download': 'Download level',
    'result.rooms': 'rooms',
    'result.walls': 'walls',
    'result.openings': 'openings',
    'output.target': 'House Plan version',
    'output.compatible': 'Compatible file for 1.84.0 or later',
    'output.current': 'New coordinates — only for House Plan versions that support them',
    'scale.easy': 'Centimetres per Easy Floorplan source unit (optional)',
    'scale.picture': 'Length of the longer image side, cm (optional)',
    'scale.hint': 'Set a real size before converting. If you change it, select the file again or convert the pasted text again.',
    'code.output_compatible_bounds': 'This floor exceeds the limits of older versions. Choose the new coordinates option or reduce the source plan.',
    'code.scale_invalid': 'Enter a positive number for the scale.',
    'result.skipped': 'level skipped: no rooms',
    'result.notes': 'What to check after the import',
    'howto.title': 'How to import',
    'howto.1': 'Open the House Plan card → General settings → Backup & transfer.',
    'howto.2': 'Pick import and choose the downloaded file: House Plan shows a preview and writes nothing until you confirm.',
    'howto.3': 'The level is added next to your existing spaces. Bind rooms to Home Assistant areas and place devices in the editor — the file carries neither.',
    'error.title': 'That did not work',
    'error.retry': 'Choose another file',
    'back': 'Back to the site',
    'note.vertices_snapped': 'Room vertices aligned to wall centrelines: {count}. Sweet Home 3D traces rooms along inner faces, so without this a shared wall would become two.',
    'note.curved_wall_straightened': 'Curved walls straightened: {count}. House Plan has no arcs.',
    'note.thickness_clamped': 'Walls thicker than {limit} cm clamped to the limit: {count}.',
    'note.edge_without_wall': 'Boundaries without a wall: {count}. They stay open — there was no wall in the file.',
    'note.opening_unhosted': 'This opening matched no wall and was skipped: {id}.',
    'note.opening_shortened': 'Opening wider than its wall, shortened to fit: {id}.',
    'note.opening_without_width': 'Opening without a width, skipped: {id}.',
    'note.room_without_polygon': 'Room without an outline, skipped: {id}.',
    'note.room_collapsed': 'Room outline collapsed after alignment and was skipped: {id}.',
    'note.level_without_rooms': 'Level “{title}” skipped: it has no rooms. House Plan builds geometry from rooms — draw them in Sweet Home 3D.',
    'note.furniture_dropped': 'Furniture, materials, lights and cameras are not carried over: House Plan is a live map of the home, not an interior editor.',
    'code.not_zip': 'This is not a Sweet Home 3D file: the archive cannot be read.',
    'code.entry_missing': 'The archive has no Home.xml. Re-save the plan in Sweet Home 3D 5.3 or newer.',
    'code.encrypted': 'The archive is password protected.',
    'code.zip64': 'This archive (zip64) is not supported.',
    'code.entry_too_large': 'The file is too large.',
    'code.entity_declaration': 'The file declares XML entities and cannot be read.',
    'code.entity_reference': 'The file contains an unknown XML entity.',
    'code.nothing_to_convert': 'The plan has no rooms. House Plan builds geometry from rooms: draw them in Sweet Home 3D and save the file again.',
    'code.room_too_complex': 'A room outline is too complex.',
    'code.unit_not_metric': 'The plan is not saved in metric units.',
    'code.file_too_large': 'The file is larger than 64 MB.',
    'code.unknown': 'Unknown error while reading the file.',
  },
};
for (const language of ['ru', 'en']) Object.assign(TEXT[language], EXTRA_TEXT[language], IFC_TEXT[language]);

let lang = 'en';

const fill = (template, values) =>
  String(template).replace(/\{(\w+)\}/g, (whole, key) =>
    (values && values[key] !== undefined ? String(values[key]) : whole));

const t = (key, values) => fill(TEXT[lang][key] ?? TEXT.en[key] ?? key, values);

function applyLanguage(next) {
  lang = TEXT[next] ? next : 'en';
  document.documentElement.lang = lang;
  try {
    localStorage.setItem('hp-convert-lang', lang);
  } catch {
    // Приватный режим: язык просто не запомнится, это не ошибка.
  }
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll('[data-lang]')) {
    node.classList.toggle('on', node.dataset.lang === lang);
  }
  if (lastResult) renderResult(lastResult);
  const pasted = format() === 'ifc' ? 'ifc' : format() === 'picture' ? 'picture' : 'easy';
  document.getElementById('drop').querySelector('h3').textContent = t(format() === 'sh3d' ? 'drop.title' : `drop.${pasted}`);
  document.getElementById('paste-instructions').textContent = t(`${pasted}.instructions`);
  document.getElementById('paste-label').textContent = t(`${pasted}.paste`);
  const scaleLabel = document.getElementById('converter-scale-label');
  if (scaleLabel) {
    show('converter-scale', ['easy', 'picture'].includes(format()));
    scaleLabel.textContent = t(format() === 'picture' ? 'scale.picture' : 'scale.easy');
  }
  renderPictureSize();
}

/** Image proportions for picture-elements: measured from a local file or typed. Never fetched. */
const pictureSize = { width: null, height: null, measured: false, unreadable: false, pending: false };
function renderPictureSize(force = false) {
  const status = document.getElementById('picture-size-status');
  if (!status) return;
  const { width, height, measured, unreadable, pending } = pictureSize;
  document.getElementById('convert-paste').disabled = pending;
  for (const key of ['width', 'height']) {
    const input = document.getElementById(`picture-${key}`);
    if (force || document.activeElement !== input) input.value = pictureSize[key] ?? '';
    input.classList.toggle('measured', measured && pictureSize[key] !== null);
  }
  status.textContent = pending ? t('picture.size.reading') : unreadable ? t('picture.size.unreadable')
    : width && height ? t(measured ? 'picture.size.measured' : 'picture.size.manual', { width, height }) : t('picture.size.missing');
}
function pictureOptions() {
  const { width, height, measured } = pictureSize;
  return width && height ? { imageWidth: width, imageHeight: height, imageMeasured: measured } : {};
}
async function measureImage(file) {
  if (!file) return;
  invalidate();
  const token = generation;
  pictureSize.unreadable = false;
  pictureSize.pending = true; renderPictureSize();
  let bitmap;
  try {
    if (file.size > MAX_FILE_BYTES) throw new Error('image too large');
    // createImageBitmap decodes the local file in memory; nothing is uploaded or requested.
    bitmap = await createImageBitmap(file);
    if (token !== generation) return;
    pictureSize.pending = false;
    pictureSize.width = bitmap.width; pictureSize.height = bitmap.height; pictureSize.measured = true;
  } catch {
    if (token !== generation) return;
    pictureSize.pending = false;
    pictureSize.width = null; pictureSize.height = null; pictureSize.measured = false; pictureSize.unreadable = true;
  } finally { bitmap?.close?.(); }
  renderPictureSize(true);
}
function typedSize(key) {
  const value = Number(document.getElementById(`picture-${key}`).value);
  pictureSize[key] = Number.isFinite(value) && value > 0 ? value : null;
  pictureSize.measured = false; pictureSize.unreadable = false;
  invalidate();
}

function convertText(text, sourceFormat) {
  const input = document.getElementById('source-scale');
  const manual = input.validity.badInput ? NaN : input.value === '' ? undefined : input.valueAsNumber;
  if (sourceFormat === 'picture') return convertPicture(text, { ...pictureOptions(), toolVersion: TOOL_VERSION, longSideCm: manual });
  return convertEasy(text, { toolVersion: TOOL_VERSION, cmPerSourceUnit: manual });
}

let lastResult = null;
let generation = 0;
let ifc = null;
let downloadTarget = DEFAULT_DOWNLOAD_TARGET;
const sourceScale = { easy: '', picture: '' };
const format = () => document.getElementById('format').value;
function invalidate() {
  ifc?.stop();
  generation++; lastResult = null;
  pictureSize.pending = false; renderPictureSize();
  show('result', false); show('error', false); show('busy', false);
  document.getElementById('levels').replaceChildren();
}

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const show = (id, visible) => {
  document.getElementById(id).hidden = !visible;
};

function noteText(note, codes = false) {
  const key = `note.${note.code}`;
  const known = TEXT[lang][key] || TEXT.en[key];
  const values = note.reason ? { ...note, reason: t(`code.${note.reason}`) } : note;
  const text = known ? fill(known, values) : `${note.code}: ${JSON.stringify(note)}`;
  if (String(note.type || '').startsWith('IFC')) return `${text} — ${note.name || '#' + note.id} (${note.type}; ${note.guid || '#' + note.id})`;
  return Number.isInteger(note.sourceIndex)
    ? `${text} [${note.code}; #${note.sourceIndex + 1}${note.sourceId ? `; id=${note.sourceId}` : ''}]`
    : codes ? `${text} [${note.code}${note.id ? `; id=${note.id}` : ''}]` : text;
}

function download(name, document_) {
  const blob = new Blob([`${JSON.stringify(document_, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  link.download = name;
  link.click();
  // Ссылка живёт ровно до клика: держать её незачем, а память жалко.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function ifcFilename(stem, level) {
  const part=(text,budget)=>{
    const chars=Array.from(String(text||'').normalize('NFKC').replace(/[^\p{L}\p{N}_.-]+/gu,'-').slice(0,256));
    while(chars.length&&new TextEncoder().encode(chars.join('')).length>budget)chars.pop();
    return chars.join('');
  };
  return ['houseplan-ifc',part(stem,50),part(level.building,40),part(level.title,60),level.spaceId].filter(Boolean).join('-')+'.json';
}

function renderResult(result) {
  lastResult = result;
  const { documents, report, stem } = result;
  const picture = report.levels.some(level => Array.isArray(level.elements));
  const isIfc = report.sourceFormat === 'ifc';
  const host = document.getElementById('levels');
  host.textContent = '';
  if (documents.length) {
    const label = element('label', null, t('output.target') + ' ');
    const select = element('select', 'input converter-input');
    select.id = 'download-target';
    for (const target of DOWNLOAD_TARGETS) {
      const option = element('option', null, t(`output.${target}`));
      option.value = target; select.append(option);
    }
    select.value = downloadTarget;
    select.addEventListener('change', () => {
      downloadTarget = select.value;
      for (const status of host.querySelectorAll('.download-status')) status.textContent = '';
    });
    label.append(select); host.append(label);
  }
  let downloadIndex = 0;
  for (const level of report.levels) {
    const card = element('div', 'level');
    card.append(element('h3', null, level.title || level.id || '—'));
    let preview;
    if (level.skipped) {
      const key=isIfc?`code.${level.skipped}`:picture?'result.picture_skipped':'result.skipped';
      card.append(element('p', 'muted', isIfc&&!TEXT[lang][key] ? `${t('code.ifc_floor_refused')} (${level.skipped})` : t(key)));
    } else {
      const stats = element('p', 'stats');
      stats.textContent = [
        `${level.rooms} ${t('result.rooms')}`,
        `${level.walls} ${t('result.walls')}`,
        `${level.openings} ${t('result.openings')}`,
        ...(level.devices !== undefined ? [`${level.devices} ${t('result.devices')}`, `${level.decor} ${t('result.decor')}`] : []),
      ].join(' · ');
      card.append(stats);
      if (isIfc && !level.selected) card.append(element('p', 'muted', t('ifc.not_selected')));
      else {
        const index = downloadIndex++;
        if (isIfc) {
          preview = ifcPreview(documents[index], level, t); card.append(preview);
          if (level.partial) card.append(element('p', 'muted', t('ifc.partial')));
        }
        const button = element('button', 'btn primary', t(isIfc && level.partial ? 'ifc.download_partial' : 'result.download'));
        const status = element('p', 'download-status');
        status.setAttribute('role', 'status');
        const token = generation;
        button.addEventListener('click', () => {
          if (token !== generation || lastResult !== result) return;
          try {
            const name = isIfc ? ifcFilename(stem, level) : `${stem}.${level.spaceId}.json`;
            download(name, documentForDownload(documents[index], downloadTarget));
          } catch (error) {
            status.textContent = t(TEXT[lang][`code.${error.code}`] ? `code.${error.code}` : 'code.unknown');
          }
        });
        card.append(button, status);
      }
    }
    const notes = [...(level.notes || [])];
    if (notes.length) {
      let notesHost=card;
      if(isIfc){notesHost=element('details');notesHost.append(element('summary',null,`${t('result.notes')} (${notes.length})`));card.append(notesHost);}
      else card.append(element('h4', 'notes-title', t('result.notes')));
      const list = element('ul', 'notes');
      for (const note of notes) {
        const row = element('li', null, noteText(note, picture));
        if (isIfc && preview && note.id) {
          const locate = element('button', 'btn ifc-note', t('ifc.locate'));
          locate.addEventListener('click', () => {
            if (!preview.highlightSource?.(note.id)) {
              const message = element('span', 'muted', ' — ' + t('ifc.no_position'));
              row.append(message); locate.disabled = true;
            }
          }); row.append(locate);
        }
        list.append(row);
      }
      notesHost.append(list);
    }
    host.append(card);
  }
  const shared = element('ul', 'notes');
  for (const item of report.items) shared.append(element('li', null, noteText(item, picture)));
  document.getElementById('shared-notes').replaceChildren(shared);
  if (isIfc) {
    const reportButton = element('button', 'btn', t('ifc.report')), token = generation;
    reportButton.addEventListener('click', () => {
      if (token !== generation || lastResult !== result) return;
      const localized={...report,language:lang,
        entities:report.entities.map(e=>({...e,...(e.reason?{message:noteText({...e,id:e.sourceId,code:e.reason})}:{})})),
        excludedVoids:(report.excludedVoids||[]).map(e=>({...e,message:noteText({...e,id:e.sourceId,code:e.reason})})),
        levels:report.levels.map(level=>({...level,notes:(level.notes||[]).map(n=>({...n,message:noteText(n)}))})),
        items:report.items.map(n=>({...n,message:noteText(n)}))};
      download(ifcFilename(stem,{spaceId:'report'}),localized);
    });
    document.getElementById('shared-notes').append(reportButton);
  }
  show('result', true);
  show('error', false);
  show('busy', false);
}

function renderError(code, detail, report = null) {
  const key = `code.${code}`;
  const known = TEXT[lang][key] || TEXT.en[key];
  document.getElementById('error-text').textContent = known || t('code.unknown');
  const details = document.getElementById('error-detail');
  details.textContent = detail && !known ? detail : '';
  details.hidden = !details.textContent;
  show('error', true);
  show('result', false);
  show('busy', false);
  if (report) {
    renderResult({ documents: [], report, stem: 'refused' });
    show('error', true);
  }
}

async function handleFile(file) {
  if (!file) return;
  invalidate();
  const token = generation, sourceFormat = format();
  if (sourceFormat === 'ifc') { ifc.read(file); return; }
  show('busy', true);
  show('error', false);
  show('result', false);
  try {
    if (file.size > (sourceFormat === 'sh3d' ? MAX_FILE_BYTES : MAX_EASY_BYTES)) {
      renderError(sourceFormat === 'sh3d' ? 'file_too_large' : 'easy_file_too_large');
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (token !== generation) return;
    const converted = sourceFormat === 'sh3d' ? convertHome(await readSh3d(bytes), { toolVersion: TOOL_VERSION })
      : convertText(new TextDecoder('utf-8', { fatal: true }).decode(bytes), sourceFormat);
    if (token !== generation) return;
    const { documents, report } = converted;
    renderResult({
      documents,
      report,
      stem: file.name.replace(/\.(sh3d|json|ya?ml)$/i, '') || 'plan',
    });
  } catch (error) {
    if (token !== generation) return;
    const code = error && error.code ? error.code : 'unknown';
    renderError(code, error instanceof ConvertError ? error.message : String(error?.message || ''), error.report);
  }
}

export function mount() {
  // The branded RU/EN site owns its locale and a small set of editorial copy.
  // The standalone page keeps its existing saved/browser-language selection.
  const siteLanguage = window.HOUSEPLAN_CONVERTER_COPY ? document.documentElement.lang : null;
  if (TEXT[siteLanguage]) Object.assign(TEXT[siteLanguage], window.HOUSEPLAN_CONVERTER_COPY);
  const input = document.getElementById('file');
  const zone = document.getElementById('drop');
  // Insert the same control in offline and branded shells, without making
  // the existing PHP markup a dependency of converter behaviour.
  const scale = element('section', 'converter-picture');
  scale.id = 'converter-scale';
  const label = element('label');
  const labelText = element('span'); labelText.id = 'converter-scale-label';
  const scaleInput = element('input', 'input converter-input');
  scaleInput.id = 'source-scale'; scaleInput.type = 'number'; scaleInput.step = 'any';
  scaleInput.value = sourceScale[format()] ?? '';
  const hint = element('p'); hint.dataset.i18n = 'scale.hint'; hint.id = 'converter-scale-hint';
  scaleInput.setAttribute('aria-describedby', hint.id);
  label.append(labelText, scaleInput); scale.append(label, hint); zone.before(scale);
  scaleInput.addEventListener('input', () => {
    sourceScale[format()] = scaleInput.value;
    input.value = '';
    invalidate();
  });
  ifc = ifcController({ text: t, language: () => lang, onCancel: invalidate,
    onBusy: phase => {
      show('busy', !!phase); show('ifc-cancel', !!phase);
      document.getElementById('busy-text').textContent = phase ? t(`ifc.${phase}`) : '';
    }, onResult: renderResult, onError: renderError });
  document.getElementById('ifc-cancel').addEventListener('click', invalidate);
  document.getElementById('format').addEventListener('change', () => {
    invalidate(); input.value = '';
    scaleInput.value = sourceScale[format()] ?? '';
    input.accept = format() === 'sh3d' ? '.sh3d,application/zip' : format() === 'ifc' ? '.ifc' : '.yaml,.yml,.json,text/yaml,application/json';
    show('easy-input', ['easy','picture'].includes(format())); show('picture-size', format() === 'picture'); show('ifc-info', format() === 'ifc');
    show('ifc-cancel', false); document.getElementById('busy-text').textContent = t('busy'); applyLanguage(lang);
  });
  document.getElementById('paste').addEventListener('input', invalidate);
  document.getElementById('convert-paste').addEventListener('click', () => {
    invalidate();
    const sourceFormat = format();
    try { renderResult({ ...convertText(document.getElementById('paste').value, sourceFormat), stem: sourceFormat === 'picture' ? 'picture-plan' : 'easy-plan' }); }
    catch (error) { renderError(error.code || 'unknown', '', error.report); }
  });
  const imageInput = document.getElementById('picture-image-file');
  document.getElementById('picture-image').addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => measureImage(imageInput.files[0]));
  for (const key of ['width', 'height']) document.getElementById(`picture-${key}`).addEventListener('input', () => typedSize(key));
  input.addEventListener('change', () => handleFile(input.files[0]));
  document.getElementById('pick').addEventListener('click', () => input.click());
  document.getElementById('retry').addEventListener('click', () => input.click());
  for (const event of ['dragenter', 'dragover']) {
    zone.addEventListener(event, (raw) => {
      raw.preventDefault();
      zone.classList.add('over');
    });
  }
  for (const event of ['dragleave', 'drop']) {
    zone.addEventListener(event, () => zone.classList.remove('over'));
  }
  zone.addEventListener('drop', (raw) => {
    raw.preventDefault();
    const file = raw.dataTransfer?.files?.[0];
    if (format() === 'picture' && file?.type.startsWith('image/')) measureImage(file);
    else handleFile(file);
  });
  for (const node of document.querySelectorAll('[data-lang]')) {
    node.addEventListener('click', () => applyLanguage(node.dataset.lang));
  }
  let saved = null;
  try {
    saved = localStorage.getItem('hp-convert-lang');
  } catch {
    saved = null;
  }
  applyLanguage(siteLanguage || saved || (String(navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en'));
}
