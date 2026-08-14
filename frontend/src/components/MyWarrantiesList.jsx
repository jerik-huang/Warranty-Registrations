import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { getMyWarranties, deleteUserWarranty } from '../api'
import { useFormatTime } from '../utils/time'
import { useT } from '../i18n'

export default function MyWarrantiesList({ limit = 20, compact = false }) {
  const t = useT()
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const formatTime = useFormatTime()

  const [confirmId, setConfirmId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [delError, setDelError] = useState(null)

  const [q, setQ] = useState('') // committed search term sent to the API
  const [inputValue, setInputValue] = useState('') // controlled input value
  const debounceRef = useRef(null)

  const load = useCallback(() => {
    setLoading(true)
    setDelError(null)
    getMyWarranties({ page: 1, page_size: Math.max(limit, 1), q: q || undefined })
      .then((res) => {
        setItems((res.items || []).slice(0, limit))
        setTotal(res.total || 0)
      })
      .catch(() => {
        setItems([])
        setTotal(0)
      })
      .finally(() => setLoading(false))
  }, [q, limit])

  useEffect(() => {
    load()
  }, [load])

  const handleConfirmDelete = (id) => {
    setDeletingId(id)
    setDelError(null)
    deleteUserWarranty(id)
      .then(() => {
        setConfirmId(null)
        load()
      })
      .catch(() => {
        setDelError(t('user.deleteFailed'))
      })
      .finally(() => setDeletingId(null))
  }

  const onSearchChange = (e) => {
    const v = e.target.value
    setInputValue(v)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setQ(v), 300)
  }

  const clearSearch = () => {
    setInputValue('')
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setQ('')
  }

  const content = loading ? (
    <p className="text-sm text-gray-400">{t('user.loading')}</p>
  ) : items.length === 0 ? (
    <div className="rounded-md border border-dashed border-gray-300 bg-white p-8 text-center">
      <p className="text-sm text-gray-500">{t('user.empty')}</p>
      <a
        href="/warranty"
        className="mt-2 inline-block text-sm text-blue-600 hover:underline"
      >
        {t('user.emptyLink')}
      </a>
    </div>
  ) : (
    <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-left text-gray-500">
          <tr>
            <th className="px-4 py-2 font-medium">{t('user.col.submittedAt')}</th>
            <th className="px-4 py-2 font-medium">{t('user.col.name')}</th>
            <th className="px-4 py-2 font-medium">{t('user.col.email')}</th>
            <th className="px-4 py-2 font-medium">{t('user.col.platform')}</th>
            <th className="px-4 py-2 font-medium">{t('user.col.product')}</th>
            <th className="px-4 py-2 font-medium">{t('user.col.sn')}</th>
            <th className="px-4 py-2 font-medium">{t('user.col.action')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {items.map((it) => (
            <tr key={it.id} className="hover:bg-gray-50">
              <td className="whitespace-nowrap px-4 py-2 text-gray-600">
                {formatTime(it.created_at)}
              </td>
              <td className="px-4 py-2 text-gray-900">{it.name || '-'}</td>
              <td className="px-4 py-2 text-gray-600">{it.email || '-'}</td>
              <td className="px-4 py-2 text-gray-600">{it.platform_value || '-'}</td>
              <td className="px-4 py-2 text-gray-600">{it.product_value || '-'}</td>
              <td className="px-4 py-2 text-gray-600">{it.sn_code || '-'}</td>
              <td className="whitespace-nowrap px-4 py-2">
                {confirmId === it.id ? (
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">{t('user.confirmDelete')}</span>
                    <button
                      type="button"
                      disabled={deletingId === it.id}
                      onClick={() => handleConfirmDelete(it.id)}
                      className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                    >
                      {t('user.confirmDeleteYes')}
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === it.id}
                      onClick={() => setConfirmId(null)}
                      className="text-xs text-gray-500 hover:underline"
                    >
                      {t('user.confirmDeleteNo')}
                    </button>
                  </span>
                ) : (
                  <span className="flex items-center gap-3">
                    <Link
                      to={`/user/my-warranties/${it.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      {t('user.edit')}
                    </Link>
                    <button
                      type="button"
                      disabled={deletingId === it.id}
                      onClick={() => setConfirmId(it.id)}
                      className="text-red-600 hover:underline disabled:opacity-50"
                    >
                      {deletingId === it.id ? t('user.deleted') : t('user.delete')}
                    </button>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {delError && (
        <div className="px-4 py-2 text-xs text-red-500">{delError}</div>
      )}
      {!compact && (
        <div className="px-4 py-2 text-xs text-gray-400">
          {t('user.total', { n: total })}
        </div>
      )}
    </div>
  )

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <input
          type="text"
          value={inputValue}
          onChange={onSearchChange}
          placeholder={t('user.searchPlaceholder')}
          className="w-full max-w-xs rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        {inputValue && (
          <button
            type="button"
            onClick={clearSearch}
            className="text-sm text-gray-500 hover:underline"
          >
            {t('user.clear')}
          </button>
        )}
      </div>
      {content}
    </div>
  )
}
