import { useState, useEffect, useMemo, useRef } from 'react'
import './App.css'
import AddSiteForm from './components/AddSiteForm'
import ImportBookmarks from './components/ImportBookmarks'
import EditSiteForm from './components/EditSiteForm'
import { fallbackIcon, getFaviconUrl } from './utils/site'

// 站点访问密码：只有一个密码，在 Cloudflare Pages 的环境变量 SITE_PASSWORD 里设置。
// 校验在服务端（functions/api/auth.js）完成，前端不再存密码、也不再设单独的编辑密码。
// 登录后编辑直接开关；登录态是 HttpOnly Cookie，有效期 30 天。
function App() {
  const [sites, setSites] = useState([])
  const [selectedSites, setSelectedSites] = useState([])
  const [showAddForm, setShowAddForm] = useState(false)
  const [showImportForm, setShowImportForm] = useState(false)
  const [activeCategory, setActiveCategory] = useState('常用站点')
  const [editMode, setEditMode] = useState(false)
  const [showAddCategoryForm, setShowAddCategoryForm] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [editingCategory, setEditingCategory] = useState(null)
  const [editCategoryName, setEditCategoryName] = useState('')
  // 分类排序：存在 KV 键 category_order 里的分类名数组，null 表示还没取到（本地开发取不到时按数据出现顺序排）
  const [categoryOrder, setCategoryOrder] = useState(null)
  // 网址块排序：存在 KV 键 site_order 里，按分类存站点 id 数组，
  // { "分类名": [id, ...], "常用站点": [id, ...] }，null 表示还没取到。
  // 不在顺序表里的站点（新加的、刚改过分类的）自动排在最后。
  const [siteOrder, setSiteOrder] = useState(null)
  const [dragSiteId, setDragSiteId] = useState(null)
  const [dropSiteId, setDropSiteId] = useState(null)
  // 拖动结束后的那次 click 会冒泡到卡片上（会误打开编辑框），用它挡一下
  const suppressClickRef = useRef(false)
  const [editingSite, setEditingSite] = useState(null)
  const [showEditForm, setShowEditForm] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [authed, setAuthed] = useState(null)
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const backgroundTimestamp = useMemo(() => Date.now(), [])
  const siteName = import.meta.env.VITE_SITE_NAME || '我的网址导航'
  // 背景图片来源：优先用环境变量 VITE_BG_IMAGE_URL（填完整的图片地址），
  // 没设置时用默认的每日 Bing 壁纸。变量是 VITE_ 前缀，改完需要重新部署才生效。
  // 每次刷新都重新拉取：地址后面拼一个本次加载的时间戳，浏览器会把它当成新地址，
  // 不走缓存。以前只有默认 Bing 壁纸拼了时间戳，自定义地址是固定不变的，刷新后浏览器
  // 直接用缓存里的旧图，所以自定义地址也要拼上（地址本身已有 ? 时用 & 拼）。
  const backgroundImageUrl = useMemo(() => {
    const custom = (import.meta.env.VITE_BG_IMAGE_URL || '').trim()
    if (custom) {
      const separator = custom.includes('?') ? '&' : '?'
      return `${custom}${separator}t=${backgroundTimestamp}`
    }
    return `https://api.xsot.cn/bing?jump=true&t=${backgroundTimestamp}`
  }, [backgroundTimestamp])

  // 只有真正的分类占位（名称“分类占位: …”或 url 为 #）才不展示成卡片。
  // 注意：线上数据里有 6 条真实站点被误标了 isPlaceholder（卧龙资源、橘子盘搜、
  // PDF24、甬哥工具、文本转语音、zAI），它们有真实名称和网址，不能只按 isPlaceholder 过滤。
  const isCategoryPlaceholder = (site) =>
    site.isPlaceholder &&
    ((site.name || '').startsWith('分类占位') || site.url === '#')
  const visibleSites = useMemo(() => sites.filter(site => !isCategoryPlaceholder(site)), [sites])
  // “常用站点”是虚拟分类，不对应 site.category，而是由 isCommon 标记决定：
  // 任意分类的站点被标为常用后，都会同时出现在“常用站点”和它原来的分类里。
  // realCategories 是数据里真实存在的分类，传给添加/编辑表单做下拉选项，
  // 虚拟分类不放进表单，避免新建站点直接以“常用站点”为 category。
  const realCategories = useMemo(
    () => [...new Set(sites.map(site => site.category).filter(Boolean))].filter(c => c !== '常用站点'),
    [sites]
  )
  // 侧边栏的分类按保存的顺序排：先按 categoryOrder 里的顺序放还存在的分类，
  // 没进顺序表的新分类（刚添加的）按数据出现顺序追加在后面。
  // “常用站点”是虚拟分类，不进顺序表，始终固定在第一位。
  const orderedRealCategories = useMemo(() => {
    if (!categoryOrder) return realCategories
    const ordered = categoryOrder.filter(c => realCategories.includes(c))
    realCategories.forEach(c => { if (!ordered.includes(c)) ordered.push(c) })
    return ordered
  }, [realCategories, categoryOrder])
  const categories = useMemo(() => ['常用站点', ...orderedRealCategories], [orderedRealCategories])
  const categoryCounts = useMemo(() => {
    const counts = { '常用站点': visibleSites.filter(site => site.isCommon).length }
    visibleSites.forEach(site => {
      if (site.category) counts[site.category] = (counts[site.category] || 0) + 1
    })
    return counts
  }, [visibleSites])

  useEffect(() => {
    fetchSites()
  }, [])

  const filteredSites = visibleSites.filter(site => {
    const categoryMatch = activeCategory === '常用站点'
      ? !!site.isCommon
      : site.category === activeCategory
    const searchMatch = !searchTerm ||
                       site.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                       site.url.toLowerCase().includes(searchTerm.toLowerCase())
    return categoryMatch && searchMatch
  })

  // 当前视图的站点按保存的顺序排：先按 site_order[当前分类] 里的顺序放，
  // 不在顺序表里的按数据原有顺序追加在最后。搜索时也按这个顺序排，但不允许拖动。
  const orderedFilteredSites = useMemo(() => {
    if (!siteOrder || !siteOrder[activeCategory]) return filteredSites
    const rank = new Map(siteOrder[activeCategory].map((id, i) => [id, i]))
    return [...filteredSites].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id) : Infinity
      const rb = rank.has(b.id) ? rank.get(b.id) : Infinity
      return ra - rb
    })
  }, [filteredSites, siteOrder, activeCategory])

  const fetchSites = async () => {
    try {
      const response = await fetch('/api/sites')
      if (response.status === 401) {
        setAuthed(false)
        return
      }
      if (!response.ok) throw new Error('Failed to fetch')
      const data = await response.json()
      setSites(Array.isArray(data) ? data : [])
      setAuthed(true)
      fetchCategoryOrder()
      fetchSiteOrder()
    } catch (error) {
      console.error('Error fetching sites:', error)
      // 数据只从 KV 取；本地开发没有 Pages Functions 时接口不存在，这里显示空站，不再用内置数据兜底
      setSites([])
      setAuthed(true)
    }
  }

  const fetchCategoryOrder = async () => {
    try {
      const response = await fetch('/api/category-order')
      if (!response.ok) throw new Error('Failed to fetch category order')
      const data = await response.json()
      setCategoryOrder(Array.isArray(data) ? data : [])
    } catch (error) {
      // 本地开发没有 Pages Functions，取不到顺序时按数据出现顺序排
      console.error('Error fetching category order:', error)
      setCategoryOrder(null)
    }
  }

  const saveCategoryOrder = async (order) => {
    try {
      const response = await fetch('/api/category-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order })
      })
      if (!response.ok) throw new Error('保存分类顺序失败')
    } catch (error) {
      console.error('Error saving category order:', error)
    }
  }

  const fetchSiteOrder = async () => {
    try {
      const response = await fetch('/api/site-order')
      if (!response.ok) throw new Error('Failed to fetch site order')
      const data = await response.json()
      setSiteOrder(data && typeof data === 'object' && !Array.isArray(data) ? data : {})
    } catch (error) {
      // 本地开发没有 Pages Functions，取不到顺序时按数据原有顺序排
      console.error('Error fetching site order:', error)
      setSiteOrder(null)
    }
  }

  // 只保存当前分类的顺序（拖动 / ← → 移动时用）
  const saveSiteOrder = async (category, order) => {
    try {
      const response = await fetch('/api/site-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, order })
      })
      if (!response.ok) throw new Error('保存站点顺序失败')
    } catch (error) {
      console.error('Error saving site order:', error)
    }
  }

  // 全量保存整个 site_order（改名 / 删除分类时同步清理顺序表里的旧分类名用）
  const saveSiteOrderMap = async (map) => {
    try {
      const response = await fetch('/api/site-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: map })
      })
      if (!response.ok) throw new Error('保存站点顺序失败')
    } catch (error) {
      console.error('Error saving site order:', error)
    }
  }

  // 编辑模式下点分类旁的 ↑ ↓，把该分类上移/下移一位，顺序立即保存到 KV。
  // “常用站点”固定在第一位，不参与移动。
  const handleMoveCategory = (category, direction) => {
    const index = orderedRealCategories.indexOf(category)
    const target = direction === 'up' ? index - 1 : index + 1
    if (index < 0 || target < 0 || target >= orderedRealCategories.length) return
    const newOrder = [...orderedRealCategories]
    newOrder[index] = orderedRealCategories[target]
    newOrder[target] = category
    setCategoryOrder(newOrder)
    saveCategoryOrder(newOrder)
  }

  // 把当前视图的站点顺序保存到 KV（只保存当前分类的顺序）。
  // 搜索时看到的只是子集，不能拿它当全量顺序存，所以搜索时禁止移动。
  const applySiteOrder = (newOrderedIds) => {
    if (searchTerm) return
    setSiteOrder(prev => ({ ...(prev || {}), [activeCategory]: newOrderedIds }))
    saveSiteOrder(activeCategory, newOrderedIds)
  }

  // 编辑模式下点卡片下方的 ← →，把该站点左移/右移一位，顺序立即保存到 KV。
  // 手机上拖动不方便时用这个；桌面端直接拖卡片就行。
  const handleMoveSite = (site, direction) => {
    if (searchTerm) return
    const ids = orderedFilteredSites.map(s => s.id)
    const index = ids.indexOf(site.id)
    const target = direction === 'left' ? index - 1 : index + 1
    if (index < 0 || target < 0 || target >= ids.length) return
    const newIds = [...ids]
    newIds[index] = ids[target]
    newIds[target] = site.id
    applySiteOrder(newIds)
  }

  // 拖到某张卡片上：插到它前面。拖到最后一张后面用网格空白处的 onDrop（放到最后）。
  const handleDropSite = (targetSite) => {
    if (!dragSiteId || dragSiteId === targetSite.id) return
    const ids = orderedFilteredSites.map(s => s.id).filter(id => id !== dragSiteId)
    const targetIndex = ids.indexOf(targetSite.id)
    if (targetIndex < 0) return
    ids.splice(targetIndex, 0, dragSiteId)
    applySiteOrder(ids)
  }

  // 拖到网格空白处：放到最后一位
  const handleDropSiteAtEnd = () => {
    if (!dragSiteId) return
    const ids = orderedFilteredSites.map(s => s.id).filter(id => id !== dragSiteId)
    ids.push(dragSiteId)
    applySiteOrder(ids)
  }

  const handleDragEndSite = () => {
    setDragSiteId(null)
    setDropSiteId(null)
    // 拖动结束后的 click 会冒泡到卡片上（会误打开编辑框），挡 50ms
    suppressClickRef.current = true
    setTimeout(() => { suppressClickRef.current = false }, 50)
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setAuthError('')
    setAuthLoading(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authPassword })
      })
      if (response.status === 404) {
        // 本地开发没有 Pages Functions，登录接口不存在时直接进入空站预览
        setAuthPassword('')
        setSites([])
        setAuthed(true)
        return
      }
      if (response.status === 401) {
        setAuthError('密码错误，请重新输入')
        return
      }
      if (!response.ok) {
        setAuthError('登录失败，请重试')
        return
      }
      setAuthPassword('')
      setAuthed(true)
      await fetchSites()
    } catch (error) {
      console.error('Error logging in:', error)
      setAuthError('登录失败，请重试')
    } finally {
      setAuthLoading(false)
    }
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/auth', { method: 'DELETE' })
    } catch (error) {
      console.error('Error logging out:', error)
    }
    setAuthed(false)
    setEditMode(false)
    setSites([])
    setSelectedSites([])
    setAuthPassword('')
  }

  const handleSiteSelect = (id) => {
    setSelectedSites(prev => {
      if (prev.includes(id)) return prev.filter(siteId => siteId !== id)
      else return [...prev, id]
    })
  }

  const handleBatchDelete = async () => {
    if (selectedSites.length === 0) return
    try {
      const response = await fetch('/api/sites', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedSites })
      })
      if (!response.ok) throw new Error('删除失败')
      setSites(prev => prev.filter(site => !selectedSites.includes(site.id)))
      setSelectedSites([])
    } catch (error) {
      console.error('Error deleting sites:', error)
      setSites(prev => prev.filter(site => !selectedSites.includes(site.id)))
      setSelectedSites([])
    }
  }

  const handleAddSite = (newSite) => {
    setSites(prev => [...prev, newSite])
    setShowAddForm(false)
  }

  const handleImportComplete = () => {
    fetchSites()
    setShowImportForm(false)
  }

  const handleAddCategory = async (categoryName) => {
    if (!categoryName || categoryName.trim() === '') return
    try {
      if (categories.includes(categoryName.trim())) {
        alert('分类已存在')
        return
      }
      const response = await fetch('/api/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: categoryName.trim() })
      })
      if (!response.ok) throw new Error('添加分类失败')
      const updatedSites = await response.json()
      setSites(updatedSites)
      setNewCategory('')
      setShowAddCategoryForm(false)
    } catch (error) {
      console.error('Error adding category:', error)
      setNewCategory('')
      setShowAddCategoryForm(false)
    }
  }

  // 重命名分类：该分类下所有站点的 category 一起改。
  // “常用站点”是虚拟分类，不能改名；新名称不能与已有分类重名。
  const handleRenameCategory = async (oldName, newName) => {
    const trimmed = (newName || '').trim()
    if (!trimmed || trimmed === oldName) {
      setEditingCategory(null)
      return
    }
    if (trimmed === '常用站点') {
      alert('常用站点是系统分类，不能使用该名称')
      return
    }
    if (realCategories.includes(trimmed)) {
      alert('分类已存在')
      return
    }
    try {
      const response = await fetch('/api/categories', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldCategory: oldName, newCategory: trimmed })
      })
      if (!response.ok) throw new Error('重命名分类失败')
      const updatedSites = await response.json()
      setSites(updatedSites)
      if (activeCategory === oldName) setActiveCategory(trimmed)
      // 顺序表里的旧名字同步改成新名字，改名后位置不变
      if (categoryOrder && categoryOrder.includes(oldName)) {
        const newOrder = categoryOrder.map(c => c === oldName ? trimmed : c)
        setCategoryOrder(newOrder)
        saveCategoryOrder(newOrder)
      }
      // 站点顺序表里该分类的顺序也跟着改名，位置不变
      if (siteOrder && siteOrder[oldName]) {
        const newMap = { ...siteOrder }
        newMap[trimmed] = newMap[oldName]
        delete newMap[oldName]
        setSiteOrder(newMap)
        saveSiteOrderMap(newMap)
      }
      setEditingCategory(null)
    } catch (error) {
      console.error('Error renaming category:', error)
      setSites(prev => prev.map(site => site.category === oldName ? { ...site, category: trimmed } : site))
      if (activeCategory === oldName) setActiveCategory(trimmed)
      setCategoryOrder(prev => prev ? prev.map(c => c === oldName ? trimmed : c) : prev)
      setSiteOrder(prev => {
        if (!prev || !prev[oldName]) return prev
        const newMap = { ...prev }
        newMap[trimmed] = newMap[oldName]
        delete newMap[oldName]
        return newMap
      })
      setEditingCategory(null)
    }
  }

  // 删除分类：该分类下所有站点一起删，删前二次确认。
  // “常用站点”是虚拟分类，不能删除；被删分类里的站点即使标了常用，
  // 删掉后也不会再出现在常用站点里。
  const handleDeleteCategory = async (category) => {
    const count = categoryCounts[category] || 0
    if (!window.confirm(`删除分类“${category}”将同时删除该分类下的 ${count} 个站点，确定吗？`)) return
    const deletedIds = sites.filter(site => site.category === category).map(site => site.id)
    try {
      const response = await fetch('/api/categories', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category })
      })
      if (!response.ok) throw new Error('删除分类失败')
      const updatedSites = await response.json()
      setSites(updatedSites)
      setSelectedSites(prev => prev.filter(id => !deletedIds.includes(id)))
      // 顺序表里去掉已删的分类；即使不立即保存，渲染时也会过滤掉不存在的分类，下次移动分类时自动修正
      setCategoryOrder(prev => prev ? prev.filter(c => c !== category) : prev)
      // 站点顺序表里也去掉已删分类的顺序
      if (siteOrder && siteOrder[category]) {
        const newMap = { ...siteOrder }
        delete newMap[category]
        setSiteOrder(newMap)
        saveSiteOrderMap(newMap)
      }
      if (activeCategory === category) setActiveCategory('常用站点')
    } catch (error) {
      console.error('Error deleting category:', error)
      setSites(prev => prev.filter(site => site.category !== category))
      setSelectedSites(prev => prev.filter(id => !deletedIds.includes(id)))
      setCategoryOrder(prev => prev ? prev.filter(c => c !== category) : prev)
      setSiteOrder(prev => {
        if (!prev || !prev[category]) return prev
        const newMap = { ...prev }
        delete newMap[category]
        return newMap
      })
      if (activeCategory === category) setActiveCategory('常用站点')
    }
  }

  const handleEditSite = (site) => {
    setEditingSite(site)
    setShowEditForm(true)
  }

  const handleUpdateSite = async (updatedSite) => {
    try {
      const response = await fetch('/api/sites', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedSite)
      })
      if (!response.ok) throw new Error('更新失败')
      const updatedSites = await response.json()
      setSites(updatedSites)
      setEditingSite(null)
      setShowEditForm(false)
    } catch (error) {
      console.error('Error updating site:', error)
      setSites(prev => prev.map(site => site.id === updatedSite.id ? updatedSite : site))
      setEditingSite(null)
      setShowEditForm(false)
    }
  }

  // 编辑模式下点卡片右上角星标，设置/取消该站点在“常用站点”中显示。
  // 只改 isCommon 标记，不改站点原来的 category，所以它会同时留在原分类里。
  // 走现有的 PUT 接口，后端不需要改；接口失败时先按本地改动显示，刷新后以 KV 为准。
  const handleToggleCommon = async (site) => {
    const updatedSite = { ...site, isCommon: !site.isCommon }
    try {
      const response = await fetch('/api/sites', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedSite)
      })
      if (!response.ok) throw new Error('更新失败')
      const updatedSites = await response.json()
      setSites(updatedSites)
    } catch (error) {
      console.error('Error updating site:', error)
      setSites(prev => prev.map(s => s.id === updatedSite.id ? updatedSite : s))
    }
  }

  const activeLabel = searchTerm ? `搜索“${searchTerm}”` : activeCategory

  if (authed === null) {
    return (
      <div className="lock-screen" style={{ backgroundImage: `url(${backgroundImageUrl})` }}>
        <p className="lock-loading">加载中…</p>
      </div>
    )
  }

  if (!authed) {
    return (
      <div className="lock-screen" style={{ backgroundImage: `url(${backgroundImageUrl})` }}>
        <form className="lock-card" onSubmit={handleLogin}>
          <h1>{siteName}</h1>
          <p>请输入访问密码</p>
          <input
            type="password"
            value={authPassword}
            onChange={(e) => setAuthPassword(e.target.value)}
            placeholder="访问密码"
            required
            autoFocus
          />
          {authError && <p className="lock-error">{authError}</p>}
          <button type="submit" className="btn btn-blue btn-block" disabled={authLoading}>
            {authLoading ? '验证中…' : '进入'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="nav-layout" style={{ backgroundImage: `url(${backgroundImageUrl})` }}>
      <aside className="nav-sidebar">
        <div className="sidebar-brand">
          <h1>{siteName}</h1>
          <button
            className={`btn btn-sm ${editMode ? 'btn-gray' : 'btn-amber'}`}
            onClick={() => setEditMode(!editMode)}
          >
            {editMode ? '退出编辑' : '编辑'}
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜索站点名称或网址..."
          />
          {searchTerm && (
            <button className="search-clear" onClick={() => setSearchTerm('')} aria-label="清除搜索">×</button>
          )}
        </div>

        <nav className="sidebar-categories">
          <div className="sidebar-label">分类</div>
          <div className="category-list">
            {categories.map((category, index) => (
              <div key={category} className="category-row">
                <button
                  className={`category-item ${activeCategory === category ? 'active' : ''}`}
                  onClick={() => setActiveCategory(category)}
                >
                  <span>{category}</span>
                  <span className="category-count">{categoryCounts[category] || 0}</span>
                </button>
                {editMode && category !== '常用站点' && (
                  <div className="category-actions">
                    <button
                      className="category-action-btn"
                      title="上移"
                      aria-label={`上移分类 ${category}`}
                      disabled={index === 1}
                      onClick={() => handleMoveCategory(category, 'up')}
                    >↑</button>
                    <button
                      className="category-action-btn"
                      title="下移"
                      aria-label={`下移分类 ${category}`}
                      disabled={index === categories.length - 1}
                      onClick={() => handleMoveCategory(category, 'down')}
                    >↓</button>
                    <button
                      className="category-action-btn"
                      title="重命名分类"
                      aria-label={`重命名分类 ${category}`}
                      onClick={() => { setEditingCategory(category); setEditCategoryName(category); }}
                    >✎</button>
                    <button
                      className="category-action-btn danger"
                      title="删除分类"
                      aria-label={`删除分类 ${category}`}
                      onClick={() => handleDeleteCategory(category)}
                    >🗑</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </nav>

        {editMode && (
          <div className="sidebar-actions">
            <div className="sidebar-label">编辑</div>
            <button className="btn btn-blue btn-block" onClick={() => setShowAddForm(true)}>添加站点</button>
            <button className="btn btn-green btn-block" onClick={() => setShowImportForm(true)}>导入收藏</button>
            <button className="btn btn-purple btn-block" onClick={() => setShowAddCategoryForm(true)}>添加分类</button>
            <button
              className="btn btn-red btn-block"
              onClick={handleBatchDelete}
              disabled={selectedSites.length === 0}
            >
              批量删除{selectedSites.length > 0 ? ` (${selectedSites.length})` : ''}
            </button>
          </div>
        )}

        <div className="sidebar-footer">
          共 {visibleSites.length} 个站点 · {categories.length} 个分类
          {editMode && selectedSites.length > 0 && <span> · 已选 {selectedSites.length} 个</span>}
          <button className="logout-btn" onClick={handleLogout}>退出登录</button>
        </div>
      </aside>

      <main className="nav-main">
        <header className="main-header">
          <h2>{activeLabel}</h2>
          <p>
            {filteredSites.length} 个站点
            {searchTerm ? ` · 在“${activeCategory}”中搜索` : ''}
            {editMode && !searchTerm ? ' · 拖动卡片可调整顺序' : ''}
          </p>
        </header>

        {filteredSites.length === 0 ? (
          <div className="empty-state">
            <p>
              {searchTerm
                ? '没有找到匹配的站点'
                : activeCategory === '常用站点'
                  ? '还没有常用站点'
                  : '这个分类下还没有站点'}
            </p>
            {activeCategory === '常用站点' && !searchTerm ? (
              <p className="empty-hint">进编辑模式，点任意分类里站点卡片右上角的星标即可加入常用站点</p>
            ) : editMode ? (
              <button className="btn btn-blue" onClick={() => setShowAddForm(true)}>添加站点</button>
            ) : (
              <p className="empty-hint">点击左侧“编辑”添加第一个站点</p>
            )}
          </div>
        ) : (
          <div
            className="site-grid"
            onDragOver={(e) => { if (dragSiteId) e.preventDefault() }}
            onDrop={(e) => {
              // 只处理拖到网格空白处的情况（拖到卡片上由卡片自己的 onDrop 处理，那里已 stopPropagation）
              e.preventDefault()
              if (e.target === e.currentTarget) handleDropSiteAtEnd()
            }}
          >
            {orderedFilteredSites.map(site => (
              <div
                key={site.id}
                className={`site-card${dragSiteId === site.id ? ' dragging' : ''}${dropSiteId === site.id ? ' drag-over' : ''}`}
                onClick={() => { if (suppressClickRef.current) return; editMode && handleEditSite(site) }}
                draggable={editMode && !searchTerm}
                onDragStart={(e) => {
                  if (!editMode || searchTerm) { e.preventDefault(); return }
                  setDragSiteId(site.id)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', site.id)
                }}
                onDragOver={(e) => {
                  if (!editMode || searchTerm || !dragSiteId || dragSiteId === site.id) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dropSiteId !== site.id) setDropSiteId(site.id)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleDropSite(site)
                  setDropSiteId(null)
                }}
                onDragEnd={handleDragEndSite}
              >
                {editMode && !searchTerm && (
                  <span className="drag-handle" title="拖动排序" aria-label="拖动排序">⋮⋮</span>
                )}
                {editMode && (
                  <button
                    className={`common-toggle ${site.isCommon ? 'active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); handleToggleCommon(site); }}
                    title={site.isCommon ? '取消常用站点' : '设为常用站点'}
                    aria-label={site.isCommon ? '取消常用站点' : '设为常用站点'}
                  >
                    {site.isCommon ? '★' : '☆'}
                  </button>
                )}
                <a href={site.url} target="_blank" rel="noopener noreferrer" draggable={editMode ? false : undefined} onClick={(e) => !editMode && e.stopPropagation()} className="site-icon">
                  <img src={getFaviconUrl(site.url)} alt={`${site.name} icon`} draggable={editMode ? false : undefined} onError={(e) => e.target.src = fallbackIcon} />
                </a>
                <a href={site.url} target="_blank" rel="noopener noreferrer" draggable={editMode ? false : undefined} className="site-name">{site.name}</a>
                {editMode && (
                  <div className="site-edit-row" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={selectedSites.includes(site.id)} onChange={() => handleSiteSelect(site.id)} onClick={(e) => e.stopPropagation()} />
                    <button
                      className="move-btn"
                      onClick={(e) => { e.stopPropagation(); handleMoveSite(site, 'left'); }}
                      disabled={!!searchTerm || orderedFilteredSites[0]?.id === site.id}
                      title="左移一位"
                      aria-label={`左移 ${site.name}`}
                    >←</button>
                    <button
                      className="move-btn"
                      onClick={(e) => { e.stopPropagation(); handleMoveSite(site, 'right'); }}
                      disabled={!!searchTerm || orderedFilteredSites[orderedFilteredSites.length - 1]?.id === site.id}
                      title="右移一位"
                      aria-label={`右移 ${site.name}`}
                    >→</button>
                    <button onClick={(e) => { e.stopPropagation(); handleEditSite(site); }}>编辑</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {showAddForm && <AddSiteForm onAdd={handleAddSite} onCancel={() => setShowAddForm(false)} categories={orderedRealCategories}/>}
      {showImportForm && <ImportBookmarks onComplete={handleImportComplete} onCancel={() => setShowImportForm(false)} />}
      {showEditForm && editingSite && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 50 }}>
          <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '8px' }}>
            <EditSiteForm site={editingSite} categories={orderedRealCategories} onUpdate={handleUpdateSite} onCancel={() => { setShowEditForm(false); setEditingSite(null) }} />
          </div>
        </div>
      )}
      {showAddCategoryForm && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '8px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 'bold' }}>添加分类</h2>
            <form onSubmit={(e) => { e.preventDefault(); handleAddCategory(newCategory); }}>
              <input type="text" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} required />
              <button type="submit">添加</button>
              <button type="button" onClick={() => setShowAddCategoryForm(false)}>取消</button>
            </form>
          </div>
        </div>
      )}
      {editingCategory && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '8px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 'bold' }}>重命名分类</h2>
            <form onSubmit={(e) => { e.preventDefault(); handleRenameCategory(editingCategory, editCategoryName); }}>
              <input type="text" value={editCategoryName} onChange={(e) => setEditCategoryName(e.target.value)} required />
              <button type="submit">保存</button>
              <button type="button" onClick={() => setEditingCategory(null)}>取消</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
export default App
