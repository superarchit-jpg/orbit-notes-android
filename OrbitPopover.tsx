import React,{useEffect,useState} from 'react';
import {ScrollView,useWindowDimensions,View} from 'react-native';
import type {StyleProp,ViewStyle} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Animated,{FadeIn,FadeOut} from 'react-native-reanimated';
import {motion,space} from './orbitUiTokens';
import {placeMenu} from './orbitMenuPlacement';
import {useOrbitAccessibility} from './orbitAccessibility';

type Position=ReturnType<typeof placeMenu>;
type Props={
  anchor:View|null;frame:View|null;preferAbove?:boolean;
  width:number;style:StyleProp<ViewStyle>;children:React.ReactNode;
};

export default function OrbitPopover({anchor,frame,preferAbove=false,width,style,children}:Props){
  const {reducedMotion}=useOrbitAccessibility();
  const window=useWindowDimensions();
  const insets=useSafeAreaInsets();
  const menuWidth=Math.min(width,window.width-space.lg);
  const maxHeight=Math.max(64,window.height-insets.top-insets.bottom-space.xl);
  const [height,setHeight]=useState(0);
  const [position,setPosition]=useState<Position|null>(null);

  useEffect(()=>{
    if(!anchor||!frame)return;
    let active=true;
    frame.measureInWindow((fx,fy,fw,fh)=>{
      anchor.measureInWindow((x,y,w,h)=>{
        if(!active||fw<=0||fh<=0||w<=0||h<=0)return;
        setPosition(placeMenu({x,y,width:w,height:h},{x:fx,y:fy,width:fw,height:fh},
          {height:window.height,top:insets.top,bottom:insets.bottom},{width:menuWidth,height,preferAbove}));
      });
    });
    return()=>{active=false;};
  },[anchor,frame,height,preferAbove,menuWidth,window.height,window.width,insets.top,insets.bottom]);

  useEffect(()=>()=>{anchor?.focus?.();},[anchor]);

  const placement=position?{left:position.left,top:position.top,right:undefined,bottom:undefined}:undefined;
  return <Animated.View entering={reducedMotion?undefined:FadeIn.duration(motion.menu)} exiting={reducedMotion?undefined:FadeOut.duration(motion.menu)}
    onLayout={event=>setHeight(event.nativeEvent.layout.height)}
    style={[style,placement,{width:menuWidth,maxHeight}]}>
    <ScrollView keyboardShouldPersistTaps="handled" bounces={false}
      style={{flexGrow:0}}>{children}</ScrollView>
  </Animated.View>;
}
