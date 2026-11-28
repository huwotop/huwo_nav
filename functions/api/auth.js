// 站点访问密码登录 / 退出
// 密码只在服务端校验，变量名 SITE_PASSWORD，在 Cloudflare Pages
// Settings > Environment variables 里设置（不要用 VITE_ 前缀，
// VITE_ 变量会被打包进前端 JS，任何人看源码都能拿到）。
// 登录成功后发一个 HttpOnly Cookie：nav_auth = SHA-256(密码)，有效期 30 天。
// 改密码后旧 Cookie 的哈希对不上，会自动失效，需要重新登录。
// 如果没有配置 SITE_PASSWORD，视为不设密码，直接放行（不锁站）。

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method;

  // POST 登录：{ password }
  if (method === 'POST') {
    try {
      const { password } = await request.json();

      if (!env.SITE_PASSWORD) {
        return json({ ok: true, noPassword: true });
      }
      if (!password || password !== env.SITE_PASSWORD) {
        return json({ error: '密码错误' }, 401);
      }

      const token = await sha256Hex(env.SITE_PASSWORD);
      return json({ ok: true }, 200, [
        `nav_auth=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`,
      ]);
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  // DELETE 退出登录：清除 Cookie
  if (method === 'DELETE') {
    return json({ ok: true }, 200, [
      'nav_auth=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
    ]);
  }

  return new Response('Method Not Allowed', {
    status: 405,
    headers: { Allow: 'POST, DELETE' },
  });
}

function json(data, status = 200, setCookie = []) {
  const headers = { 'Content-Type': 'application/json' };
  if (setCookie.length > 0) headers['Set-Cookie'] = setCookie.join(', ');
  return new Response(JSON.stringify(data), { status, headers });
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
