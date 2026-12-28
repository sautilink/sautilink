/** Load side-effect UI modules through ordinary ESM dependencies, once per app.
 * esbuild's global inject option also injects them into their own dependencies;
 * a controller importing shared icon data can otherwise run before that data.
 */
export function browserEntrySource(source, controllers){
 return controllers.map(file=>`import ${JSON.stringify(file.replaceAll('\\','/'))};`).join('\n')+'\n'+source;
}
