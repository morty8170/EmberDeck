/** Map in CSS px for liquid-glass-react. The cross section of the rounded rim
 * varies continuously from a flat face to a nearly vertical tangent. R and G
 * are the displacement of the background. Type and icons stay on a plane above.
 */
const rimOf=(w:number,h:number,radius:number)=>Math.min(40,Math.max(14,radius*.98),w*.22,h*.23)
export function edgeMap(w:number,h:number,corner:number) {
  const scale=Math.min(1,512/Math.max(w,h))
  const width=Math.max(2,Math.round(w*scale)),height=Math.max(2,Math.round(h*scale))
  const pixels=new Uint8ClampedArray(width*height*4)
  const radius=Math.min(corner,w/2,h/2)
  const rim=rimOf(w,h,radius)
  const gain=Math.min(118,4.55*rim)
  for(let y=0;y<height;y++) {
    const dy=(y+.5)*h/height-h/2, by=Math.abs(dy)-h/2+radius
    for(let x=0;x<width;x++) {
      const i=(y*width+x)*4
      const dx=(x+.5)*w/width-w/2,bx=Math.abs(dx)-w/2+radius
      const nx=Math.max(0,bx),ny=Math.max(0,by)
      const len=Math.sqrt(nx*nx+ny*ny)
      const depth=radius-len-Math.min(0,Math.max(bx,by))
      pixels[i]=128; pixels[i+1]=128; pixels[i+2]=128; pixels[i+3]=255
      if(depth>=rim)continue
      const t=1-Math.max(0,depth)/rim
      const tilt=Math.asin(Math.min(.997,t*t))
      const bent=tilt-Math.asin(Math.sin(tilt)/1.47)
      const bend=gain*(.64*Math.tan(bent)+.37*t*t)
      const ux=len>0?nx/len:Number(bx>by),uy=len>0?ny/len:Number(by>=bx)
      pixels[i]=128+Math.sign(dx)*ux*bend
      pixels[i+1]=128+Math.sign(dy)*uy*bend
    }
  }
  return {width,height,pixels}
}

/** Where the bent rim shows over the calm centre (white, the alpha is the share of the rim). A soft ramp of ten and more
 * pixels, so a quarter of the size draws the same picture. As a picture of its own it saves the filter a fourth use of
 * the full map: every use of a picture is copied to the graphics process again with every frame drawn.
 */
export function edgeMask(w:number,h:number,corner:number) {
  const scale=Math.min(1/4,512/Math.max(w,h))
  const width=Math.max(2,Math.round(w*scale)),height=Math.max(2,Math.round(h*scale))
  const pixels=new Uint8ClampedArray(width*height*4).fill(255)
  const radius=Math.min(corner,w/2,h/2),rim=rimOf(w,h,radius)
  for(let y=0;y<height;y++) {
    const by=Math.abs((y+.5)*h/height-h/2)-h/2+radius
    for(let x=0;x<width;x++) {
      const bx=Math.abs((x+.5)*w/width-w/2)-w/2+radius
      const depth=radius-Math.hypot(Math.max(0,bx),Math.max(0,by))-Math.min(0,Math.max(bx,by))
      const ramp=Math.min(1,Math.max(0,1-Math.max(0,depth)/rim)*1.35)
      pixels[(y*width+x)*4+3]=255*ramp*ramp*(3-2*ramp)
    }
  }
  return {width,height,pixels}
}
