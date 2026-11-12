import { keys } from '../lib/answer-keys.mjs';
import { grade } from '../lib/grade.mjs';

function json(body, status = 200, headers = {}) {
  return Response.json(body, {status, headers:{'Cache-Control':'no-store', ...headers}});
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') return json({error:'Use POST.'}, 405, {Allow:'POST'});
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return json({error:'Send a JSON submission.'}, 415);
    }
    if (Number(request.headers.get('content-length')) > 4096) return json({error:'Submission too large.'}, 413);
    let submission;
    try {
      const body = await request.text();
      if (body.length > 4096) return json({error:'Submission too large.'}, 413);
      submission = JSON.parse(body);
    } catch {
      return json({error:'Invalid JSON submission.'}, 400);
    }
    const paper = submission?.paper;
    const key = Number.isInteger(paper) ? keys[paper] : undefined;
    const result = key && grade(key, submission.responses);
    return result ? json(result) : json({error:'Paper or responses are invalid.'}, 400);
  }
};
