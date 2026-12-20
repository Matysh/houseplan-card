"""AST-only companion; neither imports nor executes House Plan modules."""
from __future__ import annotations

import ast
import json
import re
import sys

RESOLVERS = {"coordinate_cm", "migration_cell_cm", "source_plan_span_cm"}
UNIT = re.compile(r"^(?:_?cell_cm|old_cm|source_cell_cm|legacy_cell_cm|cm_per_cell|unit_cm)$")
ARITHMETIC = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)


class Scan(ast.NodeVisitor):
    def __init__(self, file: str):
        self.file = file
        self.path: list[str] = []
        self.keys: dict[str, str | int] = {}
        self.calls = set(RESOLVERS)
        self.taint: set[str] = set()
        self.out: list[dict] = []

    def report(self, node: ast.AST, rule: str) -> None:
        self.out.append({"file": self.file, "scope": ".".join(self.path) or "<module>",
                         "line": node.lineno, "rule": rule})

    @staticmethod
    def name(node):
        return node.id if isinstance(node, ast.Name) else node.attr if isinstance(node, ast.Attribute) else ""

    def value(self, node):
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.Name):
            return self.keys.get(node.id)
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
            a, b = self.value(node.left), self.value(node.right)
            if isinstance(a, str) and isinstance(b, str):
                return a + b
        return None

    def old_unit(self, node):
        name = self.name(node)
        if UNIT.fullmatch(name) or name in self.taint:
            return True
        if isinstance(node, ast.Call):
            name = self.name(node.func)
            return (name in self.calls
                    or name in {"get", "pop", "setdefault", "getattr"}
                    and any(self.value(arg) == "cell_cm" for arg in node.args)
                    or isinstance(node.func, ast.Name) and name in {"int", "float", "min", "max", "round", "abs"}
                    and any(self.old_unit(arg) for arg in node.args))
        if isinstance(node, ast.Subscript):
            return self.value(node.slice) == "cell_cm"
        if isinstance(node, ast.BinOp):
            return isinstance(node.op, ARITHMETIC) and (self.old_unit(node.left) or self.old_unit(node.right))
        if isinstance(node, ast.UnaryOp):
            return isinstance(node.op, (ast.UAdd, ast.USub)) and self.old_unit(node.operand)
        if isinstance(node, ast.IfExp):
            return self.old_unit(node.body) or self.old_unit(node.orelse)
        if isinstance(node, ast.BoolOp):
            return any(self.old_unit(value) for value in node.values)
        if isinstance(node, (ast.List, ast.Tuple)):
            return any(self.old_unit(value) for value in node.elts)
        if isinstance(node, ast.Dict):
            return any(UNIT.fullmatch(str(self.value(key))) and self.old_unit(value)
                       for key, value in zip(node.keys, node.values, strict=True))
        return False

    def visit_scope(self, node):
        outer = self.keys, self.taint, self.calls
        self.keys, self.taint, self.calls = self.keys.copy(), self.taint.copy(), self.calls.copy()
        self.path.append(node.name)
        self.generic_visit(node)
        self.path.pop()
        self.keys, self.taint, self.calls = outer

    visit_FunctionDef = visit_scope
    visit_AsyncFunctionDef = visit_scope
    visit_ClassDef = visit_scope

    def visit_ImportFrom(self, node):
        for item in node.names:
            if item.name in RESOLVERS:
                self.calls.add(item.asname or item.name)

    def assign(self, value, targets):
        if value is None:
            return
        constant = self.value(value)
        for target in targets:
            if isinstance(target, ast.Name):
                if isinstance(constant, (str, int)):
                    self.keys[target.id] = constant
                if self.old_unit(value):
                    self.taint.add(target.id)
                if self.name(value) in self.calls:
                    self.calls.add(target.id)

    def visit_Assign(self, node):
        self.assign(node.value, node.targets)
        if self.old_unit(node.value) and any(isinstance(target, (ast.Attribute, ast.Subscript))
                                            for target in node.targets):
            self.report(node, "variable-geometry-unit")
        self.generic_visit(node)

    def visit_AnnAssign(self, node):
        self.assign(node.value, [node.target])
        if self.old_unit(node.value) and isinstance(node.target, (ast.Attribute, ast.Subscript)):
            self.report(node, "variable-geometry-unit")
        self.generic_visit(node)

    def visit_Return(self, node):
        if self.old_unit(node.value):
            self.report(node, "variable-geometry-unit")
        self.generic_visit(node)

    def visit_Attribute(self, node):
        if node.attr == "cell_cm" and isinstance(node.ctx, ast.Load):
            self.report(node, "stored-cell")
        self.generic_visit(node)

    def visit_Subscript(self, node):
        if self.value(node.slice) == "cell_cm" and isinstance(node.ctx, ast.Load):
            self.report(node, "stored-cell")
        self.generic_visit(node)

    def visit_Call(self, node):
        name = self.name(node.func)
        if name in self.calls:
            self.report(node, "legacy-resolver")
        if name in {"get", "pop", "setdefault", "getattr"} and any(self.value(arg) == "cell_cm" for arg in node.args):
            self.report(node, "stored-cell")
        if any(self.old_unit(arg) for arg in [*node.args, *(entry.value for entry in node.keywords)]):
            self.report(node, "variable-geometry-unit")
        self.generic_visit(node)

    def visit_Dict(self, node):
        if any(self.old_unit(value) for value in node.values):
            self.report(node, "variable-geometry-unit")
        self.generic_visit(node)

    def visit_BinOp(self, node):
        if isinstance(node.op, ARITHMETIC) and (self.old_unit(node.left) or self.old_unit(node.right)):
            self.report(node, "variable-geometry-unit")
        self.generic_visit(node)

    def visit_BoolOp(self, node):
        if isinstance(node.op, ast.Or) and any(self.value(value) == 5 for value in node.values[1:]) \
                and self.old_unit(node.values[0]):
            self.report(node, "legacy-default")
        self.generic_visit(node)

    def visit_IfExp(self, node):
        if ((self.value(node.orelse) == 5 and self.old_unit(node.body))
                or (self.value(node.body) == 5 and self.old_unit(node.orelse))):
            self.report(node, "legacy-default")
        self.generic_visit(node)


def main() -> None:
    out = []
    for row in json.load(sys.stdin):
        scan = Scan(row["file"])
        scan.visit(ast.parse(row["source"], filename=row["file"]))
        out.extend(scan.out)
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
