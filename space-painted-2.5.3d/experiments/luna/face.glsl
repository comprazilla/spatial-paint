// Coordenadas da guia 498 × 896. A tinta acompanha as superfícies articuladas.
void face(inout vec3 p,float tag){
    if(tag<.5 || tag>13.5)return;
    float a=abs(p.x-250.);
    float s=sign(p.x-249.4);
    if(tag==3.){
        float delta=gaze*4.;
        float q=(p.x-249.4)*s-21.4;
        p.x+=delta;
        p.z-=delta*s*(.23+.058*q)+.029*delta*delta;
    }
    if(tag==4. || tag==5. || tag==13.){
        float q=(p.x-249.4)*s-21.4;
        // As mesmas chaves das margens modeladas na pose neutra.
        float up=q< -8.?mix(118.,114.8,(q+12.)/4.):
                 q< -3.?mix(114.8,112.1,(q+8.)/5.):
                 q< 3.?mix(112.1,111.6,(q+3.)/6.):
                 q< 8.?mix(111.6,112.2,(q-3.)/5.):
                 q< 11.?mix(112.2,114.,(q-8.)/3.):114.+(q-11.);
        float down=q< -7.?mix(118.,121.1,(q+12.)/5.):
                   q< -2.?mix(121.1,122.4,(q+7.)/5.):
                   q< 4.?mix(122.4,122.,(q+2.)/6.):
                   q< 9.?mix(122.,119.9,(q-4.)/5.):mix(119.9,115.,(q-9.)/3.);
        float shift=blink*max(0.,down-up+.32);
        if(tag==4. || tag==13.){
            float gap=tag==4.?up-(p.y+.45*s):p.y+.45*s-down;
            shift*=1.-smoothstep(.1,tag==4.?4.:3.,gap);
        }
        float dy=shift*(tag==13.?-.22:.82);
        p.z+=.84*blink-.052*dy*(2.*(p.y-117.+.45*s)+dy);
        p.y+=dy;
    }
    if(tag==6.)p.y-=smile*1.9+talk*.75-blink*.65;
    float d=p.y-(149.65-.72*a*a*.01+.09*exp(-a*a/3.24));
    float w=max(0.,1.-pow(a*.1,2.8));
    float lift=smile*1.55*smoothstep(2.,11.,a)*(1.-smoothstep(10.,18.,a));
    if(tag>=7. && tag<=11.){
        float t=tag==7.?0.:(tag==8.?1.:clamp(d+.5,0.,1.));
        p.y+=talk*w*(7.1*t-1.5)-lift;
        p.z-=talk*t*w*1.65;
    }
    if(tag==1. && p.y>130.){
        float mask=smoothstep(0.,14.,p.z);
        float low=smoothstep(-.6,.6,d);
        float chin=smoothstep(3.,13.,d);
        p.y+=mask*(talk*mix(w*(low*7.1-1.5)*(1.-smoothstep(2.,10.,-d)),4.8,chin)-lift*(1.-smoothstep(2.,11.,abs(d))));
        p.z-=talk*mask*low*1.65;
    }
}
