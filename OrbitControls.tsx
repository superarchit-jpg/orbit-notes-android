import React,{forwardRef,useState} from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import type {PressableProps,TextInputProps} from 'react-native';
import type {OrbitPalette} from './orbitThemeTokens';
import {shape,space,touchTarget,type} from './orbitUiTokens';
import {useOrbitAccessibility} from './orbitAccessibility';

type ControlPalette=Pick<OrbitPalette,'accent'|'selection'|'text'|'muted'|'border'|'background'|'error'>;

/** Press and keyboard focus are visual states. Actions still run on release. */
export const OrbitPressable=forwardRef<View,PressableProps&{palette:ControlPalette}>(function OrbitPressable({
  palette,children,style,onFocus,onBlur,disabled,...props
},ref){
  const [focused,setFocused]=useState(false);
  const {higherContrast}=useOrbitAccessibility();
  return <Pressable {...props} ref={ref} disabled={disabled}
    android_ripple={{color:palette.selection}}
    onFocus={event=>{setFocused(true);onFocus?.(event);}}
    onBlur={event=>{setFocused(false);onBlur?.(event);}}
    style={state=>[typeof style==='function'?style(state):style,state.pressed&&!disabled&&styles.pressed]}>
    {state=><>
      {typeof children==='function'?children(state):children}
      {focused&&!disabled&&<View pointerEvents="none" style={[styles.focus,{borderColor:palette.accent,borderWidth:higherContrast?3:2}]}>
        <View style={[styles.focus,{borderColor:palette.background,borderWidth:1,borderRadius:shape.control-2}]}/>
      </View>}
    </>}
  </Pressable>;
});

export const OrbitTextInput=forwardRef<TextInput,TextInputProps&{palette:ControlPalette;invalid?:boolean}>(function OrbitTextInput({
  palette,invalid,onFocus,onBlur,style,...props
},ref){
  const [focused,setFocused]=useState(false);
  const {higherContrast}=useOrbitAccessibility();
  return <TextInput {...props} ref={ref} selectionColor={palette.accent}
    onFocus={event=>{setFocused(true);onFocus?.(event);}}
    onBlur={event=>{setFocused(false);onBlur?.(event);}}
    placeholderTextColor={props.placeholderTextColor??palette.muted}
    style={[styles.input,{color:palette.text,borderColor:palette.border,backgroundColor:palette.background},style,
      (invalid||focused)&&{borderColor:invalid?palette.error:palette.accent},
      higherContrast&&{borderWidth:2,borderColor:invalid?palette.error:focused?palette.accent:palette.muted}]}/>;
});

type FieldProps={
  palette:ControlPalette;
  label:string;
  hint?:string;
  error?:string;
  input:TextInputProps;
  trailing?:React.ReactNode;
};

/** Credential and backup fields share label, hint, validation and visibility slots. */
export function OrbitField({palette,label,hint,error,input,trailing}:FieldProps){
  return <View style={styles.field}>
    <Text style={[type.supporting,{color:palette.muted,fontWeight:'600'}]}>{label}</Text>
    <View style={styles.fieldRow}>
      <OrbitTextInput {...input} palette={palette} accessibilityLabel={input.accessibilityLabel??label} invalid={!!error}
        style={[styles.fill,input.style]}/>
      {trailing}
    </View>
    {!!hint&&<Text style={[type.supporting,{color:palette.muted}]}>{hint}</Text>}
    {!!error&&<Text accessibilityLiveRegion="polite" style={[type.supporting,{color:palette.error}]}>{error}</Text>}
  </View>;
}

const styles=StyleSheet.create({
  pressed:{opacity:0.82},
  focus:{...StyleSheet.absoluteFillObject,borderWidth:2,borderRadius:shape.control},
  input:{...type.body,minHeight:touchTarget,borderRadius:shape.control,borderWidth:1,paddingHorizontal:space.md},
  field:{gap:space.sm},
  fieldRow:{flexDirection:'row',alignItems:'center',gap:space.xs},
  fill:{flex:1,minWidth:0},
});
