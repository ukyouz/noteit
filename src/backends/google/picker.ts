import { googleConfig, loadScript } from './config'

export type PickedFolder = { id: string; name: string }

let pickerReady: Promise<void> | null = null

function loadPicker(): Promise<void> {
  pickerReady ??= loadScript('https://apis.google.com/js/api.js').then(
    () => new Promise<void>((resolve) => gapi.load('picker', () => resolve())),
  )
  return pickerReady
}

/** Shows Google's folder picker. Resolves null if the user cancels. */
export async function pickFolder(accessToken: string): Promise<PickedFolder | null> {
  await loadPicker()
  // Below Tailwind's md breakpoint, the app's "mobile" (see barStyles' max-md).
  const margin = window.matchMedia('(min-width: 768px)').matches ? 32 : 16
  return new Promise((resolve) => {
    const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setMimeTypes('application/vnd.google-apps.folder')

    const builder = new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(accessToken)
      .setTitle('Choose your notes folder')
      // Leave a margin on each side instead of filling a narrow window edge to edge (a thinner one on phones).
      .setSize(Math.min(1051, window.innerWidth - margin), Math.min(650, window.innerHeight - margin))
      .setCallback((data: google.picker.ResponseObject) => {
        if (data.action === google.picker.Action.PICKED) {
          const doc = data.docs?.[0]
          resolve(doc ? { id: doc.id, name: doc.name ?? 'Notes' } : null)
        } else if (data.action === google.picker.Action.CANCEL) {
          resolve(null)
        }
      })
    if (googleConfig.apiKey) builder.setDeveloperKey(googleConfig.apiKey)
    if (googleConfig.appId) builder.setAppId(googleConfig.appId)
    builder.build().setVisible(true)
  })
}
