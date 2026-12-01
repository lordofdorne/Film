"""When each word of an on-screen line appears and disappears.

    text_events.py <start-s> <duration-s> <band-y> <band-h> [ref-time-s]

Run from the directory holding ref.mp4. Crops a horizontal band, finds word
columns in the frame at ref-time (when the line is fully shown), then reports
for each word when it reaches 10/50/90% of its peak brightness and when it
drops back. Reliable on black; over picture, read strips by eye as well.
"""
import sys,subprocess,numpy as np
st,du,y,h=float(sys.argv[1]),float(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4])
refT=float(sys.argv[5]) if len(sys.argv)>5 else None
W=int(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=width','-of','csv=p=0','ref.mp4'],capture_output=True,text=True).stdout.strip())
FPS=eval(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','csv=p=0','ref.mp4'],capture_output=True,text=True).stdout.strip())
raw=subprocess.run(['ffmpeg','-v','error','-ss',str(st),'-t',str(du),'-i','ref.mp4','-vf',f'crop={W}:{h}:0:{y},format=gray','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout
a=np.frombuffer(raw,np.uint8).reshape(-1,h,W).astype(int)
# text = bright thin strokes: use top-hat-ish: pixel minus row-local median
bg=np.median(a,axis=2,keepdims=True)
hi=np.clip(a-bg,0,None)
ri=int(((refT-st) if refT else du/2)*FPS)
ref=hi[ri]; cols=ref.max(0)>60
words=[];s=None
for x,c in enumerate(list(cols)+[False]):
    if c and s is None: s=x
    if not c and s is not None:
        if words and s-words[-1][1]<12: words[-1]=(words[-1][0],x)
        else: words.append((s,x))
        s=None
words=[w for w in words if w[1]-w[0]>4]
print("words x:",words, " width frac %.2f-%.2f"%(words[0][0]/W, words[-1][1]/W) if words else "")
rows=np.where(ref.max(1)>60)[0]
if len(rows): print("text rows y: %d-%d (cap height ~%dpx = %.1f%% of 1080)"%(y+rows[0],y+rows[-1],rows[-1]-rows[0],100*(rows[-1]-rows[0])/1080))
peak=[max(1,np.percentile(hi[:,:,x0:x1],99.9)) for x0,x1 in words]
for k,(x0,x1) in enumerate(words):
    v=np.array([np.percentile(hi[i][:,x0:x1],99.5) for i in range(len(hi))])/peak[k]
    def first(th):
        idx=np.where(v>=th)[0]; return st+idx[0]/FPS if len(idx) else None
    def last(th):
        idx=np.where(v>=th)[0]; return st+idx[-1]/FPS if len(idx) else None
    f=lambda t: "  -  " if t is None else f"{t:6.2f}"
    print(f"word{k}: in10 {f(first(.1))} in50 {f(first(.5))} in90 {f(first(.9))} | out90 {f(last(.9))} out10 {f(last(.1))}")
