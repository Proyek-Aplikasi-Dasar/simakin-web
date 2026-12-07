import { ref } from 'vue'
import { useToastStore } from '../stores/toast'
import { downloadExport, templateErrorMessage } from '../utils/bulk'

export function useExport() {
  const toast = useToastStore()
  const exporting = ref(false)

  async function runExport(endpoint, name) {
    if (exporting.value) return
    exporting.value = true
    try {
      await downloadExport(endpoint, name)
    } catch (err) {
      toast.show(await templateErrorMessage(err), 'error')
    } finally {
      exporting.value = false
    }
  }

  return { exporting, runExport }
}
