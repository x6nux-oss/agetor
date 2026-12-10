import { expect, test } from "bun:test";
import { renderWindowsInstallScript, windowsDownloadBase, windowsReleaseRepository } from "./windows-distribution.ts";

test("Windows release routing is opt-in and uses only GitHub slugs", () => {
  expect(windowsReleaseRepository({ GITHUB_REPOSITORY: "other/fork" })).toBe("alamops/agetor");
  expect(windowsDownloadBase({ AGETOR_WINDOWS_RELEASE_REPOSITORY: "x6nux-oss/agetor" }))
    .toBe("https://github.com/x6nux-oss/agetor/releases/latest/download");
  for (const slug of ["", "owner/..", "owner/foo/bar", "https://github.com/a/b", "a/b?x=1", "a/b\n"]) {
    expect(() => windowsReleaseRepository({ AGETOR_WINDOWS_RELEASE_REPOSITORY: slug })).toThrow();
  }
});

test("a Windows installer stages both the code and usage URL for the same release repo", async () => {
  const source = await Bun.file(new URL("./install.ps1", import.meta.url)).text();
  const rendered = renderWindowsInstallScript(source, { AGETOR_WINDOWS_RELEASE_REPOSITORY: "x6nux-oss/agetor" });
  expect(rendered).toContain('https://github.com/x6nux-oss/agetor/releases/latest/download/install.ps1');
  expect(rendered).toContain('$repo = "https://github.com/x6nux-oss/agetor/releases/latest/download"');
  expect(rendered).not.toContain("/alamops/agetor/");
  expect(renderWindowsInstallScript(source, {})).toBe(source);
  expect(() => renderWindowsInstallScript("unexpected template", {})).toThrow();
});
