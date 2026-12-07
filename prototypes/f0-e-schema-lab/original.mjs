// Adapt only module resolution. Imported TS files are byte-identical to F0-D.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const files = [
  ['core/schema.ts', '6e8777fb17ec76e7d6b180fd42d2f5bdd5644cc3'],
  ['core/engine.ts', '593e32d0d64dbf9c31cf9f9353775ac3a84330e0'],
  ['saves/checkpoint.ts', '40753d4143933e69273c0c029da6c74b0dd89ef7'],
];
const ref = new URL('./reference/', import.meta.url);
for (const [file, blob] of files) {
  const b = readFileSync(new URL(file, ref));
  const hash = createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex');
  if (hash !== blob) throw Error('Riferimento F0-D non integro: ' + file);
}
const allowed = new Set(files.map(([f]) => new URL(f, ref).href));
const hook = registerHooks({
  resolve(specifier, ctx, next) {
    if (allowed.has(ctx.parentURL) && specifier.endsWith('.js')) {
      const url = new URL(specifier.slice(0, -3) + '.ts', ctx.parentURL).href;
      if (allowed.has(url)) return next(url, ctx);
    }
    return next(specifier, ctx);
  },
});
let schema, engine, codec;
try {
  schema = await import('./reference/core/schema.ts');
  engine = await import('./reference/core/engine.ts');
  codec = await import('./reference/saves/checkpoint.ts');
} finally { hook.deregister(); }
export {schema, engine, codec};
