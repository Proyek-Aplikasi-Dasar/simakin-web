import api from '../services/api'
import { fetchAllPages } from './siswa'
import { clearRequestCache } from './requestCache'
import { MEMAKAI_KUOTA } from './lokasi'
import { ROLE_ID_BY_NAME } from '../constants/roles'

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const TZ = 'Asia/Jakarta'

export const AKUN_STATUS = {
  Aktif: { label: 'Aktif', box: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-700' },
  Nonaktif: { label: 'Nonaktif', box: 'border-red-100 bg-red-50 text-red-700', dot: 'bg-red-700' },
}

export async function fetchProfilNonaktif(role) {
  const users = await fetchAllPages('/api/users', { role_id: ROLE_ID_BY_NAME[role] })
  return new Set(users.filter((u) => u.status === 'nonaktif' && u[role]?.id).map((u) => u[role].id))
}

export async function fetchPenempatanBerjalan(role, profilId) {
  if (!['guru', 'siswa'].includes(role) || !profilId) return []
  clearRequestCache()
  const rows = await fetchAllPages('/api/lokasi-pkl', { [`${role}_id`]: profilId })
  return rows.filter((l) => MEMAKAI_KUOTA.includes(l.status))
}

export function guruTerikat(role, list) {
  return role === 'guru' && (list === false || !!list?.length)
}

export function pesanNonaktif(role, list) {
  const dasar = 'Akun ini tidak bisa login lagi.'
  if (!['guru', 'siswa'].includes(role)) return `${dasar} Akun bisa diaktifkan kembali.`
  if (list === null) return `${dasar} Memeriksa penempatan PKL…`
  if (list === false) {
    return role === 'siswa'
      ? `${dasar} Penempatan PKL belum bisa diperiksa; jika ada yang berjalan akan dibatalkan permanen.`
      : 'Penempatan PKL belum bisa diperiksa, jadi guru belum bisa dinonaktifkan. Coba lagi nanti.'
  }
  if (!list.length) return `${dasar} Tidak ada penempatan PKL yang berjalan. Akun bisa diaktifkan kembali.`
  if (role === 'guru') {
    const tempat = [...new Set(list.map((l) => l.perusahaan?.nama).filter(Boolean))].join(', ')
    return `Guru ini masih membimbing ${list.length} siswa PKL${tempat ? ` di ${tempat}` : ''}. Alihkan siswanya ke guru lain dulu, baru akun bisa dinonaktifkan.`
  }
  const tempat = list.map((l) => l.perusahaan?.nama).filter(Boolean).join(', ')
  return `${dasar} Penempatan PKL${tempat ? ` di ${tempat}` : ''} akan DIBATALKAN dan tidak bisa dipulihkan. Presensi dan jurnal tidak bisa diakses.`
}

export async function nonaktifkanAkun(userId, role, profilId) {
  await api.put(`/api/users/${userId}`, { status: 'nonaktif' })
  if (role !== 'siswa') return true
  try {
    const list = await fetchPenempatanBerjalan(role, profilId)
    for (const l of list) await api.put(`/api/lokasi-pkl/${l.id}/status`, { status: 'cancelled' })
    return true
  } catch {
    return false
  } finally {
    clearRequestCache()
  }
}

function todayWib() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
}

function previousDay(isoDate) {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

export function formatLoginTerakhir(value) {
  if (!value) return 'Belum pernah'
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(value))
  if (!m) return '—'

  const [, date, time] = m
  const today = todayWib()
  if (date === today) return `Hari ini, ${time}`
  if (date === previousDay(today)) return `Kemarin, ${time}`

  const [y, mo, d] = date.split('-').map(Number)
  return `${d} ${BULAN[mo - 1]} ${y}, ${time}`
}
