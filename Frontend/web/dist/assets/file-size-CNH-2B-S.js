function u(i){return i<1024?{unit:"b",value:String(i)}:i<1024*1024?{unit:"kb",value:(i/1024).toFixed(i<10*1024?1:0)}:{unit:"mb",value:(i/(1024*1024)).toFixed(1)}}export{u as s};
