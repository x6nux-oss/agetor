export type NativeUiLocale = "en" | "zh-CN";

const zh = {
  "Settings…": "设置…",
  "Remote Access…": "远程访问…",
  "Pair a Phone…": "配对手机…",
  "Quit Agetor Completely": "彻底退出 Agetor",
  "Edit": "编辑",
  "Go": "前往",
  "Pipelines": "流水线",
  "Worktrees…": "工作树…",
  "Git Pull Requests and Issues…": "Git 合并请求与议题…",
  "Import Sessions…": "导入会话…",
  "Window": "窗口",
  "Open Agetor": "打开 Agetor",
  "Quit Agetor": "退出 Agetor",
} as const;

export function nativeUiText(locale: NativeUiLocale, text: keyof typeof zh): string {
  return locale === "zh-CN" ? zh[text] : text;
}
