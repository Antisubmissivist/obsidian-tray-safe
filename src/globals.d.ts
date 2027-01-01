/** Put in by the build, from manifest.json. */
declare const VERSION: string;

// The build puts the text of these files into the plugin.
declare module "*.md" {
  const text: string;
  export default text;
}
