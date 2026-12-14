
// Small arithmetic parser, deliberately no eval or dynamically executed expressions.
export function calculateExpression(value){
 const s=String(value).replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/\s/g,'');
 if(!s||s.length>200)throw Error('Enter a calculation (up to 200 characters).');
 let i=0;
 const take=c=>s[i]===c?(i++,true):false;
 function atom(){
  if(take('+'))return atom();if(take('-'))return -atom();
  let n;
  if(take('(')){n=expr();if(!take(')'))throw Error('Missing closing parenthesis.');}
  else{const m=s.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);if(!m)throw Error('Enter a number.');i+=m[0].length;n=Number(m[0]);}
  while(take('%'))n/=100;
  return n;
 }
 function term(){let n=atom();for(;;){if(take('*'))n*=atom();else if(take('/')){const d=atom();if(d===0)throw Error('Cannot divide by zero.');n/=d;}else return n;}}
 function expr(){let n=term();for(;;){if(take('+'))n+=term();else if(take('-'))n-=term();else return n;}}
 const n=expr();
 if(i!==s.length)throw Error('Check the calculation.');
 if(!Number.isFinite(n))throw Error('Result is too large.');
 return Object.is(n,-0)?0:Number(n.toPrecision(14));
}
