// Flexão das falanges do extremo distal à base.
// As unhas e a polpa compartilham as mesmas matrizes.
vec2 dobraLuna(vec2 p, vec2 centro, float a){
    float c=cos(a),s=sin(a);
    return centro+mat2(c,s,-s,c)*(p-centro);
}
void extremos(inout vec3 p,float tag){
    if(tag>=71. && tag<=75.){
        float i=tag-71.;
        float raiz=28.-i*1.7;
        float meio=46.-i*1.5-i*i*.46;
        float base=p.z;
        float arco=toes*(.48-.045*i);
        p.yz=dobraLuna(p.yz,vec2(883.+i*.74,meio),
                    -.26*toes*smoothstep(meio-4.,meio+3.,base));
        p.yz=dobraLuna(p.yz,vec2(881.,raiz),arco*smoothstep(raiz-5.,raiz+6.,base));
    }
    if(tag<41. || tag>45.)return;
    bool espelho=p.x>249.;
    if(espelho)p.x=498.-p.x;
    float y=p.y;
    if(tag==41.){
        p.xy=dobraLuna(p.xy,vec2(91.,466.),-.74*grip*smoothstep(457.,470.,y));
        p.xy=dobraLuna(p.xy,vec2(105.,455.),-.67*grip*smoothstep(452.,464.,y));
        p.z+=grip*15.*smoothstep(452.,475.,y);
    } else {
        vec3 yj=vec3(483.,496.,505.);
        vec3 zj=vec3(-99.,-100.,-100.);
        float spread=.50;
        if(tag==43.){
            yj=vec3(485.,501.,514.);zj=vec3(-99.,-101.,-102.);spread=.295;
        } else if(tag==44.){
            yj=vec3(485.,501.,513.);zj=vec3(-99.,-101.,-102.);spread=.13;
        } else if(tag==45.){
            yj=vec3(484.,496.,505.);zj=vec3(-99.,-100.,-100.);spread=-.024;
        }
        vec3 a=grip*vec3(1.1,1.26,.68)*smoothstep(yj-4.,yj+5.,vec3(y));
        p.x+=spread*grip*max(0.,y-yj.x);
        p.yz=dobraLuna(p.yz,vec2(yj.z,zj.z),a.z);
        p.yz=dobraLuna(p.yz,vec2(yj.y,zj.y),a.y);
        p.yz=dobraLuna(p.yz,vec2(yj.x,zj.x),a.x);
    }
    if(espelho)p.x=498.-p.x;
}
