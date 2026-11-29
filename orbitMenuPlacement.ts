import {space} from './orbitUiTokens';

type Rectangle={x:number;y:number;width:number;height:number};

export function placeMenu(anchor:Rectangle,frame:Rectangle,bounds:{height:number;top:number;bottom:number},menu:{width:number;height:number;preferAbove:boolean}){
  const minTop=Math.max(space.sm,bounds.top-frame.y+space.sm);
  const maxBottom=Math.max(minTop,Math.min(frame.height,bounds.height-bounds.bottom-frame.y)-space.sm);
  const below=anchor.y-frame.y+anchor.height+space.xs;
  const above=anchor.y-frame.y-menu.height-space.xs;
  const opensAbove=above>=minTop&&(menu.preferAbove||below+menu.height>maxBottom);
  return {
    left:Math.max(space.sm,Math.min(anchor.x-frame.x+anchor.width-menu.width,frame.width-menu.width-space.sm)),
    top:Math.max(minTop,Math.min(opensAbove?above:below,maxBottom-menu.height)),
  };
}
