// Optional inventory metadata; absent prices are distinct from zero prices.
function inventoryMetadata(d){const out={};
 if(d.source!==undefined&&d.source!==''){if(!['unspecified','purchase','donation'].includes(d.source))throw Error('Choose purchase, donation, or unspecified for the supply source.');out.source=d.source}
 if(d.unitPrice!==undefined&&d.unitPrice!==null&&d.unitPrice!==''){if(typeof d.unitPrice!=='number'||!Number.isFinite(d.unitPrice)||d.unitPrice<0||d.unitPrice>1000000||Math.abs(d.unitPrice*10000-Math.round(d.unitPrice*10000))>.00001)throw Error('Unit price must be a non-negative number with up to four decimals.');if(typeof d.currency!=='string'||!/^[A-Z]{3}$/.test(d.currency))throw Error('Enter a three-letter currency code for the unit price.');out.unitPrice=d.unitPrice;out.currency=d.currency}
 if(d.movementType!==undefined){if(!['usage','restock','correction'].includes(d.movementType))throw Error('Invalid inventory movement type.');out.movementType=d.movementType}
 if(d.countImport!==undefined){if(typeof d.countImport!=='boolean')throw Error('Invalid physical count marker.');out.countImport=d.countImport}
 return out;
}
