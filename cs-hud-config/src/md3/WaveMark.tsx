import { memo, useId } from 'react'

export default memo(function WaveMark() {
  const id = useId()
  const sky = `url(#${id}-sky)`
  return (
    <svg className="mew-wave-mark" viewBox="0 0 1024 1024" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={id+'-tile'}><path d="M318 0H706C807 0 852 9 900 35C938 55 969 86 989 124C1015 172 1024 217 1024 318V706C1024 807 1015 852 989 900C969 938 938 969 900 989C852 1015 807 1024 706 1024H318C217 1024 172 1015 124 989C86 969 55 938 35 900C9 852 0 807 0 706V318C0 217 9 172 35 124C55 86 86 55 124 35C172 9 217 0 318 0Z"/></clipPath>
        <linearGradient id={id+'-sky'} gradientUnits="userSpaceOnUse" x1="140" y1="-10" x2="470" y2="616">
          <stop stopColor="var(--wave-sky)"/>
          <stop offset="1" stopColor="var(--mew-wave-sky-50)"/>
        </linearGradient>
        <linearGradient id={id+'-sea'} gradientUnits="userSpaceOnUse" x1="326" y1="441" x2="662" y2="1110">
          <stop stopColor="var(--wave-crest)"/>
          <stop offset="1" stopColor="var(--md-ref-palette-primary-30)"/>
        </linearGradient>
      </defs>
      <g clipPath={'url(#'+id+'-tile)'}>
        <path fill={sky} d="M0 0H1024V1024H0Z"/>
        <path fill="var(--mew-wave-sky-80)" fillOpacity=".27" d="M-40 285 C198 37 373 423 612 500 C826 569 941 341 1084 291V1080H-40Z"/>
        <path fill={'url(#'+id+'-sea)'} d="M-40 458 C180 175 410 686 696 664 C862 651 961 487 1084 428V1080H-40Z"/>
        <path fill="var(--md-ref-palette-primary-20)" fillOpacity=".34" d="M-40 805 C194 493 424 937 758 869 C915 837 987 706 1084 652V1080H-40Z"/>
      </g>
      {/* Continue the sky gradient across the cabin, keeping wave edges outside the glass. */}
      <path fill={sky} d="M306 493 C320 382 439 318 570 352 C698 383 776 479 736 610 C598 618 425 571 306 493Z"/>
      <g color="#fff"><Saucer/></g>
    </svg>
  )
})


export function Saucer() {
  return <path fill="currentColor" fillRule="evenodd" transform="translate(512 487) scale(.903) translate(-496 -477)"
        d="M257.4 407.7 C306 310 432.2 266.1 555.8 293.7 L602.4 240.1 A56 56 0 1 1 628.4 258.3 L602.8 308.1 C715 350.2 792.8 446.6 788.2 550 C890 598.5 954.4 651.3 944.5 693 C936.4 725.3 886.5 740.8 811.8 742.3 C776.2 814.4 669 806.1 643.6 730.1 Q604.6 724.7 564 716.3 C507.2 801.6 374.7 764.7 368 663.8 Q329.6 651 293.1 636.1 C234.2 686.6 140.8 646.6 140.2 562.1 C76.4 523.6 41.5 486.9 50.3 454.2 C59.3 413.7 140.9 399.1 257.4 407.7Z M284.7 476.5 C302.2 367.2 426.5 312 555.7 342.6 C683.5 374.2 772.7 470.4 730.3 595.6 C597.3 603.1 414.4 558.6 284.7 476.5Z"/>
}
