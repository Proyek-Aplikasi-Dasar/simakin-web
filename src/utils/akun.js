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

// BE tidak lagi memblokir penonaktifan guru (hanya memberi peringatan), jadi tidak ada lagi guru yang "terikat".
// Dipertahankan agar import lama tetap jalan.
export function guruTerikat() {
  return false
}

// Pesan di dialog Nonaktifkan. `list`: null = sedang diperiksa, false = gagal diperiksa, array = penempatan berjalan.
// Dampak mengikuti PUT /api/users/{id} (status: nonaktif) di BE:
// sesi/token dicabut; guru hanya diberi peringatan; penempatan siswa berstatus active dibatalkan.
export function pesanNonaktif(role, list) {
  const dasar = 'Akun ini tidak bisa login lagi dan semua sesi loginnya langsung dikeluarkan.'
  const kembali = 'Akun bisa diaktifkan kembali kapan saja.'
  if (!['guru', 'siswa'].includes(role)) return `${dasar} ${kembali}`
  if (list === null) return `${dasar} Memeriksa penempatan PKL…`
  if (list === false) {
    return role === 'siswa'
      ? `${dasar} Penempatan PKL belum bisa diperiksa; jika ada yang aktif, akan dibatalkan. ${kembali}`
      : `${dasar} Penempatan PKL belum bisa diperiksa. ${kembali}`
  }
  const aktif = list.filter((l) => l.status === 'active')
  if (role === 'guru') {
    if (!aktif.length) return `${dasar} Tidak ada siswa PKL aktif yang dibimbing. ${kembali}`
    const tempat = [...new Set(aktif.map((l) => l.perusahaan?.nama).filter(Boolean))].join(', ')
    return `${dasar} Guru ini masih membimbing ${aktif.length} siswa PKL yang berstatus aktif${tempat ? ` di ${tempat}` : ''}. Penempatan siswa tidak berubah, alihkan ke guru lain lewat Lokasi & Penempatan bila perlu.`
  }
  if (!aktif.length) return `${dasar} Tidak ada penempatan PKL aktif yang terdampak. ${kembali}`
  const tempat = aktif.map((l) => l.perusahaan?.nama).filter(Boolean).join(', ')
  return `${dasar} Penempatan PKL aktif${tempat ? ` di ${tempat}` : ''} akan DIBATALKAN dan tidak ikut aktif lagi saat akun diaktifkan kembali. Siswa tidak bisa memakai presensi dan jurnal.`
}

// PUT /api/users/{id} { status: 'nonaktif' }. Dampaknya (cabut sesi, peringatan guru, pembatalan penempatan siswa)
// dikerjakan BE; respons berisi `warning`, `siswa_bimbingan_count`, `lokasi_dibatalkan`, `siswa_masih_pkl`.
// Mengembalikan isi respons itu. Argumen kedua dan ketiga tidak dipakai lagi, dipertahankan untuk pemanggil lama.
export async function nonaktifkanAkun(userId) {
  try {
    const { data } = await api.put(`/api/users/${userId}`, { status: 'nonaktif' })
    return data ?? {}
  } finally {
    clearRequestCache()
  }
}

// PUT /api/users/{id} { status: 'aktif' }. Penempatan siswa yang sudah dibatalkan tidak dipulihkan oleh BE.
export async function aktifkanAkun(userId) {
  try {
    const { data } = await api.put(`/api/users/${userId}`, { status: 'aktif' })
    return data ?? {}
  } finally {
    clearRequestCache()
  }
}

// Hapus akun langsung (beda dengan nonaktif). Endpoint mengikuti BE per peran:
// - guru  : DELETE /api/guru/{id}  -> BE menghapus guru sekaligus akunnya
// - siswa : DELETE /api/siswa/{id} -> BE hanya soft delete siswa & membiarkan akun, jadi akun ikut dihapus
//           lewat DELETE /api/users/{id} supaya tidak tersisa di Akun & Peran
// - admin : DELETE /api/users/{id} (422 CANNOT_DELETE_SELF bila menghapus akun sendiri)
export async function hapusAkun(userId, role, profilId) {
  try {
    if (role === 'guru' && profilId) {
      const { data } = await api.delete(`/api/guru/${profilId}`)
      return data ?? {}
    }
    if (role === 'siswa' && profilId) await api.delete(`/api/siswa/${profilId}`)
    if (!userId) return {}
    try {
      const { data } = await api.delete(`/api/users/${userId}`)
      return data ?? {}
    } catch (err) {
      if (role === 'siswa' && err.response?.status === 404) return {}
      throw err
    }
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
