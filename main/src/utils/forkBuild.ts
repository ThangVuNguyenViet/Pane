import fs from 'fs';
import path from 'path';
import { boundary, decodeOptionalBoundary } from '../../../shared/validation/boundaryDecoder';

const buildInfoSchema = boundary.object({ forkBuild: boundary.optional(boundary.boolean) });

/** Where the packaged app keeps the build info `scripts/inject-build-info.js` wrote. */
function candidates(resourcesPath: string): string[] {
  return [
    path.join(resourcesPath, 'app.asar', 'main', 'dist', 'buildInfo.json'),
    path.join(resourcesPath, 'app', 'main', 'dist', 'buildInfo.json'),
  ];
}

/**
 * Whether this build came from a fork (`forkBuild` in buildInfo.json). A fork build never updates
 * itself from upstream's releases. A missing or unreadable file reads as not a fork.
 */
export function isForkBuild(resourcesPath: string = process.resourcesPath, read: (file: string) => string | undefined = file => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined)): boolean {
  for (const file of candidates(resourcesPath)) {
    try {
      const text = read(file);
      if (text === undefined) continue;
      return decodeOptionalBoundary(JSON.parse(text), buildInfoSchema)?.forkBuild === true;
    } catch {
      return false;
    }
  }
  return false;
}
