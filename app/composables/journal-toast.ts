export function useJournalToast() {
  const toastMessage = useState<string>("journal-toast-msg", () => "")
  const toastVisible = useState<boolean>("journal-toast-visible", () => false)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  function showToast(msg: string) {
    toastMessage.value = msg
    toastVisible.value = true
    if (toastTimer) {
      clearTimeout(toastTimer)
    }
    toastTimer = setTimeout(() => {
      toastVisible.value = false
    }, 2600)
  }

  return { toastMessage, toastVisible, showToast }
}
