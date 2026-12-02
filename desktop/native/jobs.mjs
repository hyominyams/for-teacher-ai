import { generate } from './providers.mjs';
export { creditUser, callBudget, completionText, readAIJson, CreditError } from '../../lib/server/credits.ts';
import { CreditError } from '../../lib/server/credits.ts';
export function creditFailure(error) {
  return Response.json({error: error instanceof Error ? error.message : '생성에 실패했습니다.'},{status:error instanceof CreditError ? error.status : 502});
}
export async function runCreditJob(req, user, operation, data, budgets, work) {
  return Response.json(await work(params => generate(req.headers.get('x-local-provider'),params,req.signal,req.headers.get('x-local-model') || '',req.headers.get('x-local-effort') || '')));
}
