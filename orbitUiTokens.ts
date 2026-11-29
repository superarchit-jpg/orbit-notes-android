/** Native layout roles shared by Settings, the library and task dialogs. */
export const space={xs:4,sm:8,md:12,lg:16,xl:24} as const;
export const shape={control:12,card:16,sheet:24,pill:28} as const;
export const elevation={floating:6,menu:12} as const;
export const motion={menu:140,drawerIn:220,drawerOut:160,archive:180} as const;
export const type={
  title:{fontSize:22,fontWeight:'600'},
  section:{fontSize:18,fontWeight:'600'},
  body:{fontSize:16,fontWeight:'400'},
  supporting:{fontSize:13,fontWeight:'400'},
  note:{fontSize:17,lineHeight:27},
  numeric:{fontVariant:['tabular-nums'] as ['tabular-nums']},
} as const;
export const touchTarget=48;
