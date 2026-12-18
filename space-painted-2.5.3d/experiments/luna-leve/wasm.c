// Mistura de dois vínculos. Matrizes afins 3 × 4 em linhas, em metros.
void skin(int n, const float *xyz, const unsigned char *link,
          const float *matrix, float *out) {
  for (int i=0; i<3*n; i+=3) {
    float x=xyz[i], y=xyz[i+1], z=xyz[i+2], w=link[i+2]/255.f;
    const float *a=matrix+12*link[i], *b=matrix+12*link[i+1];
    for(int k=0;k<3;k++,a+=4,b+=4) {
      float u=x*a[0]+y*a[1]+z*a[2]+a[3];
      float v=x*b[0]+y*b[1]+z*b[2]+b[3];
      out[i+k]=u+(v-u)*w;
    }
  }
}
