import {createContext,useContext,useEffect,useMemo,useState} from 'react';
import {AccessibilityInfo,AppState} from 'react-native';
import {useReducedMotion} from 'react-native-reanimated';
import {usesHigherContrast} from './orbitInteraction';

export const OrbitAccessibilityContext=createContext({reducedMotion:false,higherContrast:false});

export function useOrbitAccessibility(){
  return useContext(OrbitAccessibilityContext);
}

export function useSystemAccessibility(){
  const initialReducedMotion=useReducedMotion();
  const [reducedMotion,setReducedMotion]=useState(initialReducedMotion);
  const [higherContrast,setHigherContrast]=useState(false);

  useEffect(()=>{
    let currentRequest=0;
    let motionEvent=0;
    const refresh=()=>{
      const request=++currentRequest;
      const event=motionEvent;
      void AccessibilityInfo.isReduceMotionEnabled().then(value=>{
        if(request===currentRequest&&event===motionEvent)setReducedMotion(value);
      },()=>{});
      void Promise.all([usesHigherContrast(),AccessibilityInfo.isHighTextContrastEnabled().catch(()=>false)])
        .then(([displayContrast,textContrast])=>{
          if(request===currentRequest)setHigherContrast(displayContrast||textContrast);
        });
    };
    const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{
      motionEvent++;
      setReducedMotion(value);
    });
    const contrast=AccessibilityInfo.addEventListener('highTextContrastChanged',refresh);
    const activation=AppState.addEventListener('change',state=>{if(state==='active')refresh();});
    refresh();
    return()=>{
      currentRequest++;
      motion.remove();
      contrast.remove();
      activation.remove();
    };
  },[]);

  return useMemo(()=>({reducedMotion,higherContrast}),[reducedMotion,higherContrast]);
}
