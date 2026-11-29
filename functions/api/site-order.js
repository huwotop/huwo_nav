// 网址块顺序 API：顺序存在 KV 里单独的键 site_order 中，是一个按分类存站点 id 数组的对象，
// { "分类名": [id, ...], "常用站点": [id, ...] }。
// GET  /api/site-order                              取保存的顺序（没保存过返回 {}，前端按数据原有顺序排）
// POST /api/site-order { category, order }          只保存一个分类的顺序（拖动 / ← → 移动时用）
// POST /api/site-order { order: { 分类名: [id] } }  全量替换整个顺序表（改名 / 删除分类时清理旧分类名用）
// “常用站点”是虚拟分类，也有自己的一份顺序：在常用视图里拖动只改常用顺序，
// 不影响该站点在原分类里的顺序，反之亦然。
// 新加的站点不在顺序表里，前端自动把它排在最后；已删站点的 id 留在顺序表里也无害，渲染时按 id 找不到就忽略。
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

  // GET 请求 - 取保存的站点顺序
  if (method === 'GET') {
    try {
      const order = JSON.parse((await env.NAV_SITES.get('site_order')) || '{}');
      return json(order && typeof order === 'object' && !Array.isArray(order) ? order : {});
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  // POST 请求 - 保存站点顺序
  if (method === 'POST') {
    try {
      const data = await request.json();

      // 全量替换：{ order: { "分类名": [id, ...] } }
      if (data.order && typeof data.order === 'object' && !Array.isArray(data.order)) {
        const cleaned = cleanOrderMap(data.order);
        if (cleaned === null) return json({ error: '顺序格式不正确' }, 400);
        await env.NAV_SITES.put('site_order', JSON.stringify(cleaned));
        return json(cleaned);
      }

      // 单分类保存：{ category, order: [id, ...] }
      const { category, order } = data;
      if (typeof category !== 'string' || !category.trim() || !Array.isArray(order)) {
        return json({ error: '顺序格式不正确' }, 400);
      }
      const cleanedIds = cleanIdList(order);
      if (cleanedIds === null) return json({ error: '顺序格式不正确' }, 400);
      const stored = JSON.parse((await env.NAV_SITES.get('site_order')) || '{}');
      const map = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
      map[category.trim()] = cleanedIds;
      await env.NAV_SITES.put('site_order', JSON.stringify(map));
      return json(map);
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  return new Response('Method Not Allowed', {
    status: 405,
    headers: { Allow: 'GET, POST' },
  });
}

// id 数组：只留非空字符串，去重
function cleanIdList(order) {
  if (order.some((id) => typeof id !== 'string' || !id.trim())) return null;
  return [...new Set(order.map((id) => id.trim()))];
}

// 整个顺序表：键是非空分类名，值是 cleanIdList 过的 id 数组；格式不对返回 null
function cleanOrderMap(map) {
  const cleaned = {};
  for (const [category, order] of Object.entries(map)) {
    if (typeof category !== 'string' || !category.trim() || !Array.isArray(order)) return null;
    const ids = cleanIdList(order);
    if (ids === null) return null;
    cleaned[category.trim()] = ids;
  }
  return cleaned;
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
