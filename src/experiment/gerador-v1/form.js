const labels={head:'Cabeça',chest:'Tórax',waist:'Cintura',hip:'Quadril',thigh:'Coxa',calf:'Panturrilha',arm:'Braço'}

export function setupForm(profile){
  const dialog=document.querySelector('#create')
  const form=dialog.querySelector('form')
  const trigger=document.querySelector('#newProfile')
  trigger.hidden=false
  trigger.onclick=()=>dialog.showModal()
  dialog.querySelector('#cancel').onclick=()=>dialog.close()
  const fields=dialog.querySelector('#regions')
  for(const [part,label] of Object.entries(labels)){
    const row=fields.insertRow()
    row.insertCell().textContent=label
    for(const axis of ['width','depth']){
      const input=document.createElement('input')
      input.setAttribute('aria-label',label+(axis==='width'?' largura':' profundidade'))
      Object.assign(input,{type:'number',min:1,max:200,step:'any',name:axis+'.'+part,
        placeholder:String(Math.round(profile.scales[axis][part]*100))})
      row.insertCell().append(input)
    }
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    const output=form.querySelector('output')
    const submit=form.querySelector('[type=submit]')
    const file=form.elements.sheet.files[0]
    const name=form.elements.display.value.trim()
    const id=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
      .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
    const recipe={width:{},depth:{}}
    for(const input of fields.querySelectorAll('input')){
      if(!input.value) continue
      const [axis,part]=input.name.split('.')
      recipe[axis][part]=input.valueAsNumber/100
    }
    submit.disabled=true
    output.textContent='Gerando personagem…'
    try{
      if(file?.size>11*1024*1024) throw Error('Use uma folha de até 11 MB.')
      const image=file && await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(Error('Falha ao ler a folha.'))
        reader.readAsDataURL(file)
      })
      const response=await fetch('/api/gerador-v1',{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({id,name,base:profile.id,image,recipe})})
      const {message}=await response.json()
      if(!response.ok) throw Error(message)
      location.assign('?id='+id)
    }catch(error){
      output.textContent=error.message
      submit.disabled=false
    }
  }
}
