// What belongs on the photo of the PC's code, before the camera opens (PairScreen.tsx): the pairing window on the PC as it
// looks there (devices/pair/appleViews.tsx), with the same frame around the QR code and the written code beside it, outside
// the frame. A picture only: the sentence below it says the same. Its code is no code: three corner marks and one dashed
// line that winds through the rows between them.
export const PhotoPicture = () => <svg className="shot-picture" viewBox="0 0 200 104" aria-hidden="true">
  <rect className="shot-window" x={1} y={1} width={198} height={102} rx={13} />
  <rect className="shot-frame" x={10} y={10} width={84} height={84} rx={14} />
  <rect className="shot-qr" x={18} y={18} width={68} height={68} rx={7} />
  <path className="shot-marks" d="M26 26h13v13h-13zM65 26h13v13h-13zM26 65h13v13h-13z" />
  <path className="shot-dots" d="M46 26h13v3h-13v3h13v3h-13v3h13v3h-13v3H26v3h52v3H26v3h52v3H26v3h52v3H46v3h32v3H46v3h32v3H46v3h32v3H46" />
  <text className="shot-code" x={111} y={49}>XXXX-XXXX-</text><text className="shot-code" x={111} y={66}>XXXX-XXXX</text>
</svg>;
