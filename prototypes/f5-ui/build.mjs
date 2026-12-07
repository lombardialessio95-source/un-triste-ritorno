import {readFile,writeFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
const raw=await readFile(new URL('./src/data.ts',import.meta.url),'utf8');
const out='// Generato da src/data.ts con node build.mjs.\n'+stripTypeScriptTypes(raw).replace(/[ \t]+$/gm,"");
const dest=new URL('./data.js',import.meta.url);
if(process.argv.includes('--check'))assert.equal(await readFile(dest,'utf8'),out,'rigenerare data.js');
else await writeFile(dest,out);
