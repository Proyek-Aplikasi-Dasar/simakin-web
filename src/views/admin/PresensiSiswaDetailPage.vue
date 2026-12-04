<template>
  <PresensiDetail role="admin" :id="id" :siswa-id="siswaId" />
</template>

<script setup>
import PresensiDetail from '../../components/PresensiDetail.vue'

defineProps({
  id: { type: [String, Number], default: null },
  siswaId: { type: [String, Number], default: null },
})
</script>
