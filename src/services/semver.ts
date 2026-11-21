export { parseSemver, compareSemver } from "../../scripts/lib/release-validation.mjs";
import { parseSemver, compareSemver } from "../../scripts/lib/release-validation.mjs";

/** true, wenn `remote` strikt neuer als `current` ist (gleich/niedriger => kein normales Update). */
export function isNewer(remote: string, current: string): boolean {
  if (!parseSemver(remote) || !parseSemver(current)) return false;
  return compareSemver(remote, current) > 0;
}
