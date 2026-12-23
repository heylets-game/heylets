// The commit this build was made from (scripts/build-commit.ts): kept with whatever has to say what code it came from.
declare module "virtual:build-commit" {
  export const BUILD_COMMIT: { sha: string; branch: string | null; dirty: boolean; recent: [string, string, string][] };
}
