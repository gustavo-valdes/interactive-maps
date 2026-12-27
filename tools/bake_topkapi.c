// Uso: gcc -O3 -march=native -fopenmp -o bake tools/bake_topkapi.c -lm && ./bake geo.f32 gnd.f32 vol.f32
// Los dos primeros archivos los escribe tools/dump_topkapi.cjs; el resultado lo empaqueta tools/pack_topkapi.py.
// Visibilidad del cielo (armónicos de orden 1) y luz rebotada, en una grilla de 1 m, con obstáculos a 0,25 m
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define Q 4
enum{NT=192,NS=545,NY=44}; static const float T0=-62,S0=-345,Y0=-9;
#define VT (NT*Q)
#define VS (NS*Q)
#define VY (NY*Q)
static unsigned char *oc; static float gnd[NS][NT];
#define OC(t,y,s) oc[((size_t)(s)*VT+(t))*VY+(y)]
#define ID(t,y,s) (((size_t)(s)*NT+(t))*NY+(y))
int main(int c,char**v){
 oc=calloc((size_t)VT*VS*VY,1); FILE*f=fopen(v[1],"rb");float p[12];long n=0;
 while(fread(p,4,12,f)==12){n++;if(p[3]>13.5f&&p[3]<15.5f)continue;float*a=p,*b=p+4,*d=p+8;float e=fmaxf(fmaxf(hypotf(hypotf(a[0]-b[0],a[1]-b[1]),a[2]-b[2]),hypotf(hypotf(a[0]-d[0],a[1]-d[1]),a[2]-d[2])),hypotf(hypotf(d[0]-b[0],d[1]-b[1]),d[2]-b[2]));int k=(int)(e*Q*1.5f)+1;if(k>4000)k=4000;
  for(int i=0;i<=k;i++)for(int j=0;j<=k-i;j++){float u=(float)i/k,w=(float)j/k,q=1-u-w;int t=(int)floorf((a[0]*q+b[0]*u+d[0]*w-T0)*Q),y=(int)floorf((a[1]*q+b[1]*u+d[1]*w-Y0)*Q),s=(int)floorf((a[2]*q+b[2]*u+d[2]*w-S0)*Q);if(t>=0&&y>=0&&s>=0&&t<VT&&y<VY&&s<VS)OC(t,y,s)=1;}}
 fclose(f);f=fopen(v[2],"rb");if(fread(gnd,4,NS*NT,f)!=NS*NT)return 1;fclose(f);
 for(int s=0;s<VS;s++)for(int t=0;t<VT;t++){int h=(int)floorf((gnd[s/Q][t/Q]-Y0)*Q);for(int y=0;y<h&&y<VY;y++)OC(t,y,s)=1;}
 fprintf(stderr,"tri %ld\n",n);
 enum{R=96};static float D[R][3];for(int i=0;i<R;i++){float y=1-2*(i+.5f)/R,r=sqrtf(1-y*y),a=i*2.399963f;D[i][0]=cosf(a)*r;D[i][1]=y;D[i][2]=sinf(a)*r;}
 size_t N=(size_t)NT*NS*NY;float*V=calloc(N*4,4),*B=calloc(N*4,4),*E=calloc(N,4),*E2=calloc(N,4);int*H=malloc(N*R*sizeof(int));unsigned char*in=calloc(N,1);
 #pragma omp parallel for schedule(dynamic,2)
 for(int s=0;s<NS;s++)for(int t=0;t<NT;t++)for(int y=0;y<NY;y++){size_t id=ID(t,y,s);
  // punto de partida: el subvóxel libre más cercano al centro
  int bt=-1,by=0,bs=0,free=0;float bd=1e9;for(int a=0;a<Q;a++)for(int b=0;b<Q;b++)for(int c=0;c<Q;c++)if(!OC(t*Q+a,y*Q+b,s*Q+c)){free++;float d=(a-1.5f)*(a-1.5f)+(b-1.5f)*(b-1.5f)+(c-1.5f)*(c-1.5f);if(d<bd){bd=d;bt=t*Q+a;by=y*Q+b;bs=s*Q+c;}}
  if(bt<0||free<6||(y+.5f+Y0)<gnd[s][t]-.6f){in[id]=1;continue;}
  for(int i=0;i<R;i++){float x=bt+.5f,h=by+.5f,z=bs+.5f;int hit=-1;for(int k=0;k<320;k++){float st=k<40?.7f:k<120?1.f:1.8f;x+=D[i][0]*st;h+=D[i][1]*st;z+=D[i][2]*st;int a=(int)x,b=(int)h,c=(int)z;if(h>=VY)break;if(x<0||z<0||a>=VT||c>=VS){if(D[i][1]<0)hit=-2;break;}if(h<0){hit=-2;break;}if(OC(a,b,c)){int ga=(int)((x-D[i][0]*2.5f)/Q),gb=(int)((h-D[i][1]*2.5f)/Q),gc=(int)((z-D[i][2]*2.5f)/Q);ga=ga<0?0:ga>=NT?NT-1:ga;gb=gb<0?0:gb>=NY?NY-1:gb;gc=gc<0?0:gc>=NS?NS-1:gc;hit=(int)ID(ga,gb,gc);break;}}
   H[id*R+i]=hit;if(hit==-1){V[id*4]+=1;for(int q=0;q<3;q++)V[id*4+1+q]+=D[i][q];}}
  E[id]=2*V[id*4]/R;if(E[id]>1)E[id]=1;}
 fprintf(stderr,"cielo listo\n");
 for(int it=0;it<4;it++){
  #pragma omp parallel for schedule(dynamic,8)
  for(size_t id=0;id<N;id++){if(in[id])continue;float o[4]={0,0,0,0};for(int i=0;i<R;i++){int h=H[id*R+i];float e=h==-1?0:h==-2?.8f:.56f*E[h];o[0]+=e;for(int q=0;q<3;q++)o[1+q]+=e*D[i][q];}memcpy(B+id*4,o,16);}
  for(size_t id=0;id<N;id++)E2[id]=fminf(1.4f,2*(V[id*4]+B[id*4])/R);memcpy(E,E2,N*4);}
 // irradiancia: E(n)/pi = c0 + (2/3)·... · n, con los coeficientes ya normalizados
 for(size_t i=0;i<N;i++)for(int q=0;q<4;q++){float k=q?2.f/R:1.f/R;V[i*4+q]*=k;B[i*4+q]*=k;}
 // rellena lo macizo con el promedio de sus vecinos libres
 for(int it=0;it<3;it++){unsigned char*nx=malloc(N);memcpy(nx,in,N);for(int s=0;s<NS;s++)for(int t=0;t<NT;t++)for(int y=0;y<NY;y++){size_t id=ID(t,y,s);if(!in[id])continue;float a[8]={0};int m=0;for(int k=0;k<6;k++){int tt=t+(k==0)-(k==1),yy=y+(k==2)-(k==3),ss=s+(k==4)-(k==5);if(tt<0||yy<0||ss<0||tt>=NT||yy>=NY||ss>=NS)continue;size_t j=ID(tt,yy,ss);if(in[j])continue;m++;for(int q=0;q<4;q++){a[q]+=V[j*4+q];a[4+q]+=B[j*4+q];}}if(m){for(int q=0;q<4;q++){V[id*4+q]=a[q]/m;B[id*4+q]=a[4+q]/m;}nx[id]=0;}}memcpy(in,nx,N);free(nx);}
 f=fopen(v[3],"wb");fwrite(V,16,N,f);fwrite(B,16,N,f);fclose(f);return 0;}
