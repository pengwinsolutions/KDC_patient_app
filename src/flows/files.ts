/**
 * Live: opening a file the backend serves behind the patient's session (lab report PDFs,
 * invoices, documents, support attachments). One helper for every screen:
 *
 * - The file is downloaded with the bearer token (refreshed once on a 401) into memory.
 * - Images open in the in-app viewer (FileViewerHost), on both platforms.
 * - Other files (PDFs) go to the iOS share sheet, which previews them and offers
 *   "Save to Files", Mail, Books and so on.
 * - Android has no built-in way to hand an in-memory PDF to another app; that needs a
 *   native file module (react-native-blob-util). Until then it says so plainly.
 */
import { Linking, Platform, Share } from 'react-native'
import { create } from 'zustand'
import { api, download, type DownloadedFile } from '../services/live/http'
import { API_CONFIG } from '../services/config'
import { invoiceNumberFor } from '../services/live/payments'
import { errorMessage, ServiceError } from '../services/errors'
import { showToast } from '../store/toast'

export const ANDROID_PDF =
  'PDFs can’t be opened in the Android app yet. Ask KDC+ support for a copy by email.'

/** The image the in-app viewer shows (null: closed), and which file is downloading. */
export const useFileViewer = create<{ file: DownloadedFile | null; opening: string | null }>(() => ({ file: null, opening: null }))

export const closeFileViewer = () => useFileViewer.setState({ file: null })

export const isImage = (mime: string) => mime.startsWith('image/')

/** Hands a downloaded file to whoever shows it; 'viewer' or 'shared'. Throws when this phone can't. */
export async function present(file: DownloadedFile, os: string = Platform.OS): Promise<'viewer' | 'shared'> {
  if (isImage(file.mime)) {
    useFileViewer.setState({ file })
    return 'viewer'
  }
  if (os === 'ios') {
    // React Native's iOS share sheet takes a data: URL as the file's bytes.
    await Share.share({ url: file.dataUri, title: file.name })
    return 'shared'
  }
  throw new ServiceError('unsupported', ANDROID_PDF)
}

/** Downloads and opens `path` (an API path such as `patient/invoices/INV-1/pdf`). One file at a time. */
export async function openFile(path: string, name: string): Promise<'viewer' | 'shared' | 'busy'> {
  if (useFileViewer.getState().opening) return 'busy'
  useFileViewer.setState({ opening: path })
  try {
    return await present(await download(path, name))
  } finally {
    useFileViewer.setState({ opening: null })
  }
}

/** `openFile` for a button: failures become a toast. */
export async function openFileOrToast(path: string, name: string, fallback = 'We couldn’t open this file. Please try again.') {
  try {
    await openFile(path, name)
  } catch (e) {
    showToast(errorMessage(e, fallback), e instanceof ServiceError && e.code === 'unsupported' ? 'info' : 'critical')
  }
}

/** "Download invoice" for a purchase (appointment, order or lab booking code). */
export async function openInvoiceFor(ref: string) {
  try {
    const number = await invoiceNumberFor(ref)
    if (!number) {
      showToast('The invoice isn’t ready yet', 'info', 'It’s issued once the payment is complete')
      return
    }
    await openFileOrToast(filePaths.invoice(number), `${number}.pdf`, 'We couldn’t open the invoice. Please try again.')
  } catch (e) {
    showToast(errorMessage(e, 'We couldn’t open the invoice. Please try again.'), 'critical')
  }
}

/** An uploaded document in the records vault (GET patient/documents/:id, then its file). */
export async function openDocument(id: number | string) {
  try {
    const doc = await api.get<{ title: string; file: { id: number; name: string } }>(`patient/documents/${id}`)
    await openFileOrToast(filePaths.file(doc.file.id), doc.file.name || doc.title, 'We couldn’t open this document. Please try again.')
  } catch (e) {
    showToast(errorMessage(e, 'We couldn’t open this document. Please try again.'), 'critical')
  }
}

/**
 * "Download" on a prescription. iOS: the PDF goes to the share sheet (preview, Save to
 * Files, WhatsApp…). Android can't hand an in-memory PDF to another app, so the server
 * issues a 5-minute signed link and the phone's browser downloads it to Downloads.
 */
export async function downloadPrescription(code: string, os: string = Platform.OS) {
  const fallback = 'We couldn’t download the prescription. Please try again.'
  if (os === 'ios') return openFileOrToast(filePaths.prescription(code), `Prescription-${code}.pdf`, fallback)
  if (useFileViewer.getState().opening) return
  useFileViewer.setState({ opening: filePaths.prescription(code) })
  try {
    const link = await api.post<{ path: string }>(`patient/prescriptions/${encodeURIComponent(code)}/download-link`)
    await Linking.openURL(`${API_CONFIG.baseUrl}/${link.path}`)
    showToast('Downloading your prescription', 'success', `Prescription-${code}.pdf · it’ll be in Downloads`)
  } catch (e) {
    showToast(errorMessage(e, fallback), 'critical')
  } finally {
    useFileViewer.setState({ opening: null })
  }
}

/* --------------------------------------------------------------- Paths */

export const filePaths = {
  labReport: (code: string, fileId: number | string) => `patient/reports/${encodeURIComponent(code)}/files/${fileId}`,
  invoice: (number: string) => `patient/invoices/${encodeURIComponent(number)}/pdf`,
  prescription: (code: string) => `patient/prescriptions/${encodeURIComponent(code)}/pdf`,
  file: (fileId: number | string) => `files/${fileId}/content`,
  ticketAttachment: (code: string, fileId: number | string) => `me/support-tickets/${encodeURIComponent(code)}/attachments/${fileId}`,
}
