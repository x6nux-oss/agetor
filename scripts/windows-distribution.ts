/** Keep the upstream default for local builds. Fork release jobs opt in by
 * passing their repository slug as AGETOR_WINDOWS_RELEASE_REPOSITORY. */
const UPSTREAM = "alamops/agetor";

export function windowsReleaseRepository(env: NodeJS.ProcessEnv = process.env): string {
  const slug = env.AGETOR_WINDOWS_RELEASE_REPOSITORY ?? UPSTREAM;
  if (slug.trim() !== slug || !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(slug) || /\/(?:\.|\.\.)$/.test(slug)) {
    throw new Error("AGETOR_WINDOWS_RELEASE_REPOSITORY must be a GitHub owner/repository slug");
  }
  return slug;
}

export function windowsDownloadBase(env?: NodeJS.ProcessEnv): string {
  return `https://github.com/${windowsReleaseRepository(env)}/releases/latest/download`;
}

export function renderWindowsInstallScript(script: string, env?: NodeJS.ProcessEnv): string {
  const origin = windowsDownloadBase({});
  if (!script.includes(origin)) throw new Error("Windows installer template is missing its release URL");
  return script.replaceAll(origin, windowsDownloadBase(env));
}
