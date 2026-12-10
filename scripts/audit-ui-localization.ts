import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { zhCN } from "../src/mainview/lib/i18n/zh-CN";

const root = fileURLToPath(new URL("../src/mainview/", import.meta.url));
const attributes = new Set([
  "title", "aria-label", "aria-description", "placeholder", "label", "tooltip",
  "description", "alt", "emptyText", "emptyLabel", "buttonLabel", "confirmLabel",
  "cancelLabel", "errorText", "heading", "hint", "loadingText",
]);
type Candidate = { file: string; line: number; text: string; translated: boolean; source: string; exemption?: "data-only" | "technical-literal" | "stored-account-name" };
const candidates: Candidate[] = [];
// Identifiers are preserved deliberately so documentation, repos, terminals,
// and config fields match the values developers actually see and type.
const unchangedTechnicalLiterals = new Set([
  "Agetor", "Claude Code", "OpenCode", "Codex", "fx", "Gemini", "Git", "GitHub", "GH",
  "HEAD", "PATH", "tmux", "Tmux", "Homebrew", "MacPorts", "BITBUCKET_TOKEN", "BITBUCKET_EMAIL", "GITLAB_TOKEN",
  "glab", "gemini", "fx login codex", "fx login grok", "email:api_token", "KEY=value",
  "Ctrl ↵", "~/.agetor/harnesses/claude-2", "origin/", "feature/", "feature/my-task", "#number", "AIza…", "text-muted-foreground",
  "github.com / gitlab.com / bitbucket.org", "ghp_… / glpat-… / email:api_token",
  '{ "format": "agetor-bundle", "version": 1, … }',
]);

function human(text: string): boolean {
  return /\p{L}{2}/u.test(text) && !/^https?:|^\/|^[a-z]+-[a-z]+$/.test(text);
}

function scan(folder: string): void {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "public") scan(path);
      continue;
    }
    if (!/\.tsx?$/.test(path) || /\.test\.|\.d\.ts$/.test(path)) continue;
    // dictation-harness is imported only by Bun tests. Fixtures don't
    // represent app UI copy; in particular their task titles are user data.
    if (entry.name === "zh-CN.ts" || entry.name === "dictation-harness.ts") continue;
    const ast = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
    function record(node: ts.Node, text: string, translated: boolean, source: string): void {
      const normalized = text.trim().replace(/\s+/g, " ");
      if (!human(normalized)) return;
      // JS inside a template is data, not UI copy. Keep it in the report,
      // but do not count its identifier names as untranslated prose.
      const literal = ts.isTemplateExpression(node)
        ? [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join("")
        : normalized.replace(/&(?:lt|gt|amp|apos|quot|nbsp);/g, "");
      // This discovered-account label is stored as the user's account name.
      // It must not be rewritten when interface language changes.
      const storedAccountName = entry.name === "SettingsDialog.tsx" && source === "display property"
        && normalized === 'Claude (${a.email})';
      const exemption = translated ? undefined
        : storedAccountName ? "stored-account-name"
        : !/\p{L}{2}/u.test(literal) ? "data-only"
        : unchangedTechnicalLiterals.has(normalized) || (entry.name === "locale.ts" && ["English", "简体中文"].includes(normalized))
          ? "technical-literal" : undefined;
      candidates.push({
        file: relative(root, path),
        line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1,
        text: normalized,
        translated,
        source,
        exemption,
      });
    }
    function scanNode(node: ts.Node): void {
      const parent = node.parent;
      if (ts.isJsxText(node)) record(node, node.text, false, "JSX text");
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
        const value = ts.isTemplateExpression(node) ? node.getText(ast).slice(1, -1) : node.text;
        if (ts.isCallExpression(parent) && (
             (parent.expression.getText(ast) === "uiPlural" && [parent.arguments[1], parent.arguments[2]].includes(node))
             || (parent.expression.getText(ast) === "pluralText" && [parent.arguments[2], parent.arguments[3]].includes(node))
           )) {
          record(node, value, Object.hasOwn(zhCN, value), "plural lookup");
        } else if (ts.isCallExpression(parent) && parent.expression.getText(ast) === "translate" && parent.arguments[1] === node) {
          record(node, value, Object.hasOwn(zhCN, value), "locale-bound message lookup");
        } else if (ts.isCallExpression(parent) && parent.arguments[0] === node) {
          const callee = parent.expression.getText(ast);
          if (["agtText", "uiText", "deferredUiText"].includes(callee) || (entry.name === "LanguageSetting.tsx" && callee === "t")) {
            record(node, value, Object.hasOwn(zhCN, value), "message lookup");
          } else if (/^toast(?:\.(?:error|info|warning|success|loading|message))?$/.test(callee)) {
            record(node, value, false, "toast");
          }
        } else if (ts.isJsxAttribute(parent) && attributes.has(parent.name.getText(ast))) {
          record(node, value, false, "JSX attribute");
        } else if (ts.isPropertyAssignment(parent) && parent.initializer === node && attributes.has(parent.name.getText(ast).replace(/^["']|["']$/g, ""))) {
          record(node, value, false, "display property");
        } else {
          let ancestor = parent;
          let valueNode: ts.Node = node;
          while (ts.isConditionalExpression(ancestor) || ts.isParenthesizedExpression(ancestor)
              || (ts.isBinaryExpression(ancestor) && ([ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(ancestor.operatorToken.kind)
                || (ancestor.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && ancestor.right === valueNode)))) {
            valueNode = ancestor;
            ancestor = ancestor.parent;
          }
          if (ts.isJsxExpression(ancestor) && (!ts.isJsxAttribute(ancestor.parent) || attributes.has(ancestor.parent.name.getText(ast)))) {
            record(node, value, false, "JSX expression");
          }
        }
      }
      ts.forEachChild(node, scanNode);
    }
    scanNode(ast);
  }
}
scan(root);
const exempt = candidates.filter((candidate) => candidate.exemption);
const total = candidates.length - exempt.length;
const translated = candidates.filter((candidate) => candidate.translated).length;
const percent = total === 0 ? 100 : (translated * 100) / total;
const remaining = candidates.filter((candidate) => !candidate.translated && !candidate.exemption);
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ translated, total, percent, rawTotal: candidates.length, exempt, remaining }, null, 2));
} else {
  console.log(`zh-CN: ${translated}/${total} detected copy occurrences (${percent.toFixed(2)}%); ${remaining.length} need review`);
  console.log("Static audit: JSX text, readable attributes, display fields, literal toast arguments, message lookups.");
  console.log(`Preserved literals/data-only: ${exempt.length} of ${candidates.length} raw candidates (listed by --json).`);
  console.log("This is not full product coverage: dynamic strings, native menus, CLI and browser defaults need separate review.");
}
const min = process.argv.find((arg) => arg.startsWith("--minimum="))?.split("=")[1];
if (min !== undefined) {
  const target = Number(min);
  if (!min || !Number.isFinite(target) || target < 0 || target > 100) {
    console.error("--minimum must be a percentage between 0 and 100");
    process.exitCode = 2;
  } else if (percent < target) {
    process.exitCode = 1;
  }
}
