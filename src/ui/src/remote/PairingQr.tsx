// The pairing link as a QR code (props as the setup's pairing step uses them). Stand-in without a QR library: it shows
// the link as selectable text in a square of the given size, so the pairing still works by typing it. The setup branch
// brings the real QR code with the same props; when both meet, its version replaces this file.
export function PairingQr({ value, size = 220, label }: { value: string; size?: number; label: string }) {
  return (
    <figure className="pairing-qr" role="img" aria-label={label} style={{ width: size, minHeight: size }}>
      <code className="pairing-qr-text">{value}</code>
    </figure>
  );
}
