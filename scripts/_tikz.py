"""Helpers to read TikZ node text: balanced braces and LaTeX-to-text cleanup."""
import re
def balanced(s, i):
    # s[i] == '{'; return (content, end_index)
    depth=0; j=i
    while j < len(s):
        if s[j]=='{': depth+=1
        elif s[j]=='}':
            depth-=1
            if depth==0: return s[i+1:j], j+1
        j+=1
    raise ValueError
def clean(t):
    t=re.sub(r'(?m)^\s*%.*$','',t)
    t=t.replace('$\\rightarrow$','→').replace('$\\to$','→')
    t=t.replace('\\om{}','[…]').replace('\\om','[…]').replace('\\ldots','…')
    t=re.sub(r'\\hla\{', '\x01A{', t); t=re.sub(r'\\hld\{', '\x01D{', t)
    t=re.sub(r'\\hlap\{', '\x01a{', t); t=re.sub(r'\\hldp\{', '\x01d{', t)
    # resolve highlight groups to ⟦X:text⟧ markers
    out=''; i=0
    while i < len(t):
        if t[i]=='\x01':
            kind=t[i+1]; content,end=balanced(t,i+2); out+='⟦'+kind+':'+content+'⟧'; i=end
        else: out+=t[i]; i+=1
    t=out
    t=t.replace("``",'“').replace("''",'”').replace('`','‘').replace("\\&",'&').replace('\\%','%').replace('\\$','$')
    t=t.replace('---','—').replace('--','–').replace('~',' ').replace('\\,',' ')
    t=re.sub(r'\\textit\{([^}]*)\}',r'\1',t); t=re.sub(r'\\emph\{([^}]*)\}',r'\1',t)
    t=re.sub(r'\s+',' ',t).strip()
    return t
