// 分类顺序 API：顺序存在 KV 里单独的键 category_order 中，是一个分类名字符串数组。
// GET  /api/category-order            取保存的顺序（没保存过返回 []，前端按数据出现顺序排）
// POST /api/category-order { order }  保存顺序，order 是分类名数组
// “常用站点”是虚拟分类，不进这个顺序表，前端始终把它固定在第一位。
// 两个方法都需要先通过站点访问密码鉴权（Cookie nav_auth），未登录返回 401。

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method;

  if (!(await isAuthed(request, env))) {
    return new Response(JSON.stringify({ error: '未登录' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // GET 请求 - 取保存的分类顺序
  if (method === 'GET') {
    try {
      const order = JSON.parse((await env.NAV_SITES.get('category_order')) || '[]');
      return json(Array.isArray(order) ? order : []);
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  // POST 请求 - 保存分类顺序
  if (method === 'POST') {
    try {
      const { order } = await request.json();
      if (!Array.isArray(order) || order.some((name) => typeof name !== 'string' || !name.trim())) {
        return json({ error: '顺序格式不正确' }, 400);
      }
      // 去重并去掉空白项，'常用站点' 不进顺序表
      const cleaned = [...new Set(order.map((name) => name.trim()))].filter((name) => name !== '常用站点');
      await env.NAV_SITES.put('category_order', JSON.stringify(cleaned));
      return json(cleaned);
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  return new Response('Method Not Allowed', {
    status: 405,
    headers: { Allow: 'GET, POST' },
  });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Cookie nav_auth 的值应为 SHA-256(SITE_PASSWORD)，登录时由 /api/auth 发放。
async function isAuthed(request, env) {
  if (!env.SITE_PASSWORD) return true;
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(/(?:^|;\s*)nav_auth=([^;]+)/);
  if (!match) return false;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SITE_PASSWORD));
  const expected = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return match[1] === expected;
}
