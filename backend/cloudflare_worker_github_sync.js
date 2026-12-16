/**
 * !NVOLUTION Band Song Planner — Free Cloudflare Worker Relay for GitHub JSON Save
 *
 * Why this is safe & clean:
 * - Zero Google Drive / Google Sheet permissions involved.
 * - Your GitHub Fine-Grained Token stays encrypted in Cloudflare Secrets (never exposed to browsers),
 *   and is scoped ONLY to ONE repository (EuniceMadya/band_involution) -> Contents: Read & write.
 * - This Worker ONLY ever reads/writes TWO hardcoded allowlisted files on branch main:
 *     - target=planner (default): data/band-planner.json
 *     - target=studio:            data/studio-layout.json
 * - Protected by optional BAND_PIN + CORS origin allowlist + Git SHA optimistic lock (prevents overwrites).
 *
 * 3-Minute Setup on Free Cloudflare Workers (dash.cloudflare.com -> Workers & Pages -> Create):
 * 1. Create a GitHub Fine-Grained Personal Access Token:
 *      GitHub -> Settings -> Developer settings -> Personal access tokens -> Fine-grained tokens
 *      Repository access: "Only select repositories" -> EuniceMadya/band_involution
 *      Permissions -> Repository permissions -> Contents: "Read and write" (leave everything else None)
 * 2. Create a new Cloudflare Worker, paste this file, and Deploy.
 * 3. In Worker Settings -> Variables and Secrets -> Add two Secrets:
 *      - GITHUB_TOKEN = your fine-grained token from Step 1
 *      - BAND_PIN     = a shared band passcode (e.g. involution2026)
 * 4. Copy the Worker URL (https://xxx.workers.dev) + BAND_PIN into planner.html -> Cloud Save!
 *    All bandmates only need the Worker URL + BAND_PIN on their phones (never the GitHub token).
 */

const REPO_OWNER = 'EuniceMadya';
const REPO_NAME = 'band_involution';
const ALLOWED_TARGETS = {
  planner: {
    filePath: 'data/band-planner.json',
    commitPrefix: 'chore(planner): update ratings & comments',
    validate: (s) => s && typeof s === 'object' && Array.isArray(s.candidates),
  },
  studio: {
    filePath: 'data/studio-layout.json',
    commitPrefix: 'chore(studio): update rehearsal room plans',
    validate: (s) => s && typeof s === 'object' && Array.isArray(s.plans) && s.plans.length > 0,
  },
};
const BRANCH = 'main';

function resolveTarget(request, body) {
  const url = new URL(request.url);
  const raw = (body && body.target) || url.searchParams.get('target') || 'planner';
  const key = String(raw).toLowerCase();
  return ALLOWED_TARGETS[key] ? { key, ...ALLOWED_TARGETS[key] } : null;
}

const ALLOWED_ORIGINS = [
  'https://involution.band',
  'https://www.involution.band',
  'https://eunicemadya.github.io',
];

function corsHeaders(origin) {
  const isLocal = origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allow = ALLOWED_ORIGINS.includes(origin) || isLocal ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function jsonResp(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin),
    },
  });
}

function timingSafeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  const len = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function fetchGithubFile(token, filePath) {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${filePath}?ref=${BRANCH}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'involution-band-planner-worker',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(url, { headers, cf: { cacheTtl: 0 } });
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: `GitHub GET HTTP ${resp.status}` };
  }
  const data = await resp.json();
  const parsed = JSON.parse(base64ToUtf8(data.content || ''));
  return { ok: true, sha: data.sha, state: parsed };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method === 'GET') {
      const target = resolveTarget(request, null);
      if (!target) {
        return jsonResp({ ok: false, error: 'Unknown target' }, 400, origin);
      }
      try {
        const res = await fetchGithubFile(env.GITHUB_TOKEN, target.filePath);
        if (!res.ok) return jsonResp(res, res.status || 502, origin);
        return jsonResp({ ok: true, target: target.key, sha: res.sha, state: res.state }, 200, origin);
      } catch (err) {
        return jsonResp({ ok: false, error: err.message }, 500, origin);
      }
    }

    if (request.method === 'POST') {
      if (!env.GITHUB_TOKEN) {
        return jsonResp({ ok: false, error: 'Worker secret GITHUB_TOKEN not configured' }, 500, origin);
      }
      // Reject cross-site POSTs from untrusted origins
      const isLocalOrigin = origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (origin && !ALLOWED_ORIGINS.includes(origin) && !isLocalOrigin) {
        return jsonResp({ ok: false, error: 'Origin not allowed' }, 403, origin);
      }
      let body;
      try {
        body = await request.json();
      } catch (_e) {
        return jsonResp({ ok: false, error: 'Invalid JSON payload' }, 400, origin);
      }

      // Optional Band PIN: only enforced if BAND_PIN secret is configured in Cloudflare
      if (env.BAND_PIN && !timingSafeEqual(body.pin, env.BAND_PIN)) {
        return jsonResp({ ok: false, error: 'Invalid Band PIN / 乐队口令错误' }, 403, origin);
      }

      const target = resolveTarget(request, body);
      if (!target) {
        return jsonResp({ ok: false, error: 'Unknown target' }, 400, origin);
      }

      const nextState = body.state;
      if (!target.validate(nextState)) {
        return jsonResp({ ok: false, error: `Invalid ${target.key} state schema` }, 400, origin);
      }

      // Limit payload size for safety (~500KB max)
      const prettyJson = `${JSON.stringify(nextState, null, 2)}\n`;
      if (prettyJson.length > 500_000) {
        return jsonResp({ ok: false, error: 'Payload too large' }, 413, origin);
      }

      // Verify SHA unless client explicitly requested force overwrite
      const current = await fetchGithubFile(env.GITHUB_TOKEN, target.filePath);
      const currentSha = current.ok ? current.sha : undefined;
      if (body.sha && currentSha && body.sha !== currentSha && !body.force) {
        return jsonResp(
          {
            ok: false,
            conflict: true,
            latest_sha: currentSha,
            latest_state: current.state,
            error: 'Someone else saved newer changes on GitHub. Reload latest first!',
          },
          409,
          origin
        );
      }

      const who = String(body.author || 'band').replace(/[^a-zA-Z0-9 _.-]/g, '').slice(0, 32) || 'band';
      const putUrl = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${target.filePath}`;
      const putBody = {
        message: `${target.commitPrefix} by ${who}`,
        content: utf8ToBase64(prettyJson),
        branch: BRANCH,
      };
      if (currentSha) putBody.sha = currentSha;

      const putResp = await fetch(putUrl, {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          'Content-Type': 'application/json',
          'User-Agent': 'involution-band-planner-worker',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify(putBody),
      });

      const putData = await putResp.json().catch(() => ({}));
      if (!putResp.ok) {
        return jsonResp(
          { ok: false, error: putData.message || `GitHub PUT HTTP ${putResp.status}` },
          putResp.status,
          origin
        );
      }

      return jsonResp(
        {
          ok: true,
          sha: putData.content && putData.content.sha ? putData.content.sha : '',
          commit_sha: putData.commit && putData.commit.sha ? putData.commit.sha : '',
          saved_at: new Date().toISOString(),
        },
        200,
        origin
      );
    }

    return jsonResp({ ok: false, error: 'Method not allowed' }, 405, origin);
  },
};
