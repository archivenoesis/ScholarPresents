// Share the same controls in the live camera menu and recording inspector.
export function borderControls(prefix,style,change,commit) {
  const section=document.createElement('div')
  section.className='cameraBorder'
  for(const [property,label,type] of [['borderColor','Border color','color'],['borderWidth','Border weight','range']]) {
    const row=document.createElement('label'),field=document.createElement('input'),value=document.createElement('output')
    row.append(label)
    field.id=prefix+property[0].toUpperCase()+property.slice(1)
    field.type=type
    field.setAttribute('aria-label',label)
    value.htmlFor.add(field.id)
    if(type==='range') Object.assign(field,{min:0,max:18,step:.5,title:'Thickness at 720p. Set to zero to hide the border.'})
    else field.title='Choose any border color'
    field.value=style[property]
    const read=()=>type==='range'?+field.value:field.value
    function display() {
      value.value=type==='range'?read()?read()+' px':'Off':read().toUpperCase()
    }
    display()
    field.oninput=()=>{display();change(property,read())}
    field.onchange=()=>{field.oninput();commit?.()}
    if(type==='range') row.append(value,field)
    else row.append(field,value)
    section.append(row)
  }
  return section
}
