// One-time source migration. Do not run from the build: retired layout rules stay deleted.
import postcss from 'postcss';import {readFile,writeFile} from 'node:fs/promises';
const files=['app/assets/app.css','app/assets/post-media-carousel.css'];
const retired=/\.(?:sauti-(?:card(?:[-\s.#:[>]|$)|action(?:s|[-\s.#:[>]|$))|sauti-caption|sauti-media|home-feed|mobile-nav|mobile-header|composer-|ios-quick-compose|profile-(?:banner|header-image|avatar|main|topline|actions|follow-button|message-button|edit-button|name-line|heading|bio|meta|social-stats)|verification-badge)/;
let removed=0;
for(const file of files){const ast=postcss.parse(await readFile(file,'utf8'));ast.walkRules(rule=>{const keep=rule.selectors.filter(s=>!retired.test(s));removed+=rule.selectors.length-keep.length;if(!keep.length)rule.remove();else rule.selectors=keep;});ast.walkAtRules(rule=>{if(rule.nodes&&!rule.nodes.length)rule.remove();});await writeFile(file,ast.toString());}
console.log(`Removed ${removed} superseded member selectors; auth and unrelated feature styles retained.`);
