import React,{useEffect,useState} from 'react';
import type {StyleProp,ViewStyle} from 'react-native';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import Animated,{cancelAnimation,Easing,runOnJS,useAnimatedStyle,useSharedValue,withSpring,withTiming} from 'react-native-reanimated';
import {motion} from './orbitUiTokens';
import {useOrbitAccessibility} from './orbitAccessibility';

export default function OrbitDrawer({open,onOpenChange,width,style,children}:{
  open:boolean;onOpenChange:(open:boolean)=>void;width:number;style:StyleProp<ViewStyle>;children:React.ReactNode;
}){
  const {reducedMotion}=useOrbitAccessibility();
  const [rendered,setRendered]=useState(open);
  const position=useSharedValue(open?0:-width);
  const start=useSharedValue(0);
  const held=useSharedValue(false);
  const gestureTarget=useSharedValue<number|null>(null);
  useEffect(()=>{
    if(open)setRendered(true);
    const target=open?0:-width;
    if(reducedMotion&&!held.value){
      gestureTarget.value=null;
      position.value=target;
      if(!open)setRendered(false);
      return;
    }
    if(gestureTarget.value===target){gestureTarget.value=null;return;}
    if(!held.value)position.value=withTiming(target,
      {duration:open?motion.drawerIn:motion.drawerOut,easing:Easing.out(Easing.cubic)},
      finished=>{if(finished&&target<0)runOnJS(setRendered)(false);});
  },[open,width,reducedMotion]);
  const pan=Gesture.Pan().activeOffsetX([-10,10]).failOffsetY([-16,16])
    .onStart(event=>{
      held.value=true;
      cancelAnimation(position);
      start.value=position.value-event.translationX;
    })
    .onUpdate(event=>{
      const next=start.value+event.translationX;
      if(reducedMotion)position.value=Math.max(-width,Math.min(0,next));
      else if(next>0)position.value=Math.min(12,next*0.16);
      else if(next< -width)position.value=-width-Math.min(12,(-width-next)*0.16);
      else position.value=next;
    })
    .onFinalize((event,success)=>{
      if(!held.value)return;
      held.value=false;
      const velocity=success?Math.max(-1700,Math.min(1700,event.velocityX)):0;
      const openNext=success?position.value+velocity*0.1> -width*0.48:open;
      const target=openNext?0:-width;
      if(openNext!==open){
        gestureTarget.value=target;
        runOnJS(onOpenChange)(openNext);
      }
      if(reducedMotion){
        position.value=target;
        if(!openNext)runOnJS(setRendered)(false);
      }else{
        position.value=withSpring(target,{damping:30,stiffness:290,velocity,overshootClamping:true},
          finished=>{if(finished&&!openNext)runOnJS(setRendered)(false);});
      }
    });
  const animated=useAnimatedStyle(()=>({transform:[{translateX:position.value}]}));
  if(!open&&!rendered)return null;
  return <GestureDetector gesture={pan}><Animated.View style={[style,{width},animated]}>{children}</Animated.View></GestureDetector>;
}
