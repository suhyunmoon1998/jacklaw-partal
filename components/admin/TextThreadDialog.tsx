'use client'

/**
 * The texts between the office and one client, and a box to answer them.
 *
 * Opened from a client's row (Texts), and from the email the office gets when
 * a client texts (lib/officeNotice.ts links to /admin?texts=<id>). The answer
 * goes from the firm's number — the one the client texted — so it lands in the
 * same conversation on their phone. See lib/textThread.ts.
 */

import ModalPortal from '@/components/ModalPortal'
import TextThread from '@/components/admin/TextThread'

export default function TextThreadDialog({
  clientId,
  clientName,
  onClose,
}: {
  clientId: string
  clientName: string
  onClose: () => void
}) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black/70 z-[60] flex items-center justify-center p-4" onClick={onClose}>
        <div
          className="bg-white rounded-2xl w-full max-w-lg shadow-2xl animate-modal-in flex flex-col max-h-[90vh]"
          onClick={e => e.stopPropagation()}
        >
          <TextThread
            endpoint={`/api/admin/clients/${encodeURIComponent(clientId)}/texts`}
            title={`Texts with ${clientName}`}
            name={clientName}
            onClose={onClose}
          />
        </div>
      </div>
    </ModalPortal>
  )
}
