// 分类管理 API
// PUT    /api/categories  { oldCategory, newCategory }  改名：该分类下所有站点（含占位站点）的 category 一起改
// DELETE /api/categories  { category }                 删除：该分类下所有站点一起删
// “常用站点”是虚拟分类（由 isCommon 标记决定），不能改名也不能删除。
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

  // PUT 请求 - 重命名分类
  if (method === 'PUT') {
    try {
      const { oldCategory, newCategory } = await request.json();
      const oldName = (oldCategory || '').trim();
      const newName = (newCategory || '').trim();

      if (!oldName || !newName) {
        return json({ error: '分类名称不能为空' }, 400);
      }
      if (oldName === '常用站点') {
        return json({ error: '常用站点是系统分类，不能改名' }, 400);
      }
      if (newName === '常用站点') {
        return json({ error: '常用站点是系统分类，不能使用该名称' }, 400);
      }
      if (oldName === newName) {
        return json({ error: '新名称与旧名称相同' }, 400);
      }

      const sites = JSON.parse((await env.NAV_SITES.get('all_sites')) || '[]');
      if (sites.some((site) => site.category === newName)) {
        return json({ error: '分类已存在' }, 400);
      }
      if (!sites.some((site) => site.category === oldName)) {
        return json({ error: '分类不存在' }, 404);
      }

      const updatedSites = sites.map((site) =>
        site.category === oldName ? { ...site, category: newName } : site
      );
      await env.NAV_SITES.put('all_sites', JSON.stringify(updatedSites));
      return json(updatedSites);
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  // DELETE 请求 - 删除分类及其下所有站点
  if (method === 'DELETE') {
    try {
      const { category } = await request.json();
      const name = (category || '').trim();

      if (!name) {
        return json({ error: '分类名称不能为空' }, 400);
      }
      if (name === '常用站点') {
        return json({ error: '常用站点是系统分类，不能删除' }, 400);
      }

      const sites = JSON.parse((await env.NAV_SITES.get('all_sites')) || '[]');
      if (!sites.some((site) => site.category === name)) {
        return json({ error: '分类不存在' }, 404);
      }

      const updatedSites = sites.filter((site) => site.category !== name);
      await env.NAV_SITES.put('all_sites', JSON.stringify(updatedSites));
      return json(updatedSites);
    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }

  return new Response('Method Not Allowed', {
    status: 405,
    headers: { Allow: 'PUT, DELETE' },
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
