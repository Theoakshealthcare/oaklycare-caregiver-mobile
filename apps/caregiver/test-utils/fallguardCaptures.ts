/** Bodies copied from a real run of the backend (`docs/fe-captures/fallguard-override/`, placeholder data), in `test-utils/captures/fallguard-override/`. */
export function fgCapture(name: string): { status: number; body: any } {
  const file = require(`./captures/fallguard-override/${name}.json`);
  return { status: file.response.status_code, body: structuredClone(file.response.body) };
}
