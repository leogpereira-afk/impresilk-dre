import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';

const CORS_TS = fs.readFileSync(new URL('../supabase/functions/_shared/cors.ts', import.meta.url), 'utf8')
  .replace(/^export /gm, '');

export function carregarCors(ctx, executar = vm.runInContext) {
  executar(stripTypeScriptTypes(CORS_TS), ctx);
}
