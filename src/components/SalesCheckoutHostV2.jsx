"use client";
import LoadingShimmer from "@/components/LoadingShimmer";
import { isExternalPurchase } from "@/lib/external-purchase";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  Banknote,
  Check,
  Clock3,
  CreditCard,
  Landmark,
  Plus,
  Search,
  Smartphone,
  Split,
  Truck,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";

const PAYMENT_META = {
  CASH: ["Cash", Banknote],
  UPI: ["UPI", Smartphone],
  BANK: ["Bank", Landmark],
  CARD: ["Card", CreditCard],
  SPLIT: ["Split", Split],
  CREDIT: ["Credit", Clock3],
};
import { toast } from "sonner";
import { calculateSalePricing } from "@/services/pricing.service";
import { GST_STATES } from "@/lib/gst-states";
import { isWholesaleCustomer } from "@/lib/sale-customer";
import {checkoutFetch, pendingCheckoutBody} from "@/lib/checkout-request";
import { resolveCheckoutCustomer } from "@/lib/checkout-customer";
import { acquireCheckoutSubmit } from "@/lib/checkout-submit";
import { checkoutPaymentOptions, checkoutPayments, validateSalePayments } from "@/lib/checkout-payment";
import { useSalesCacheScope } from "@/components/SalesCacheContext";

const moneyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
const money = (value) => moneyFormatter.format(Number(value || 0));
const amount = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const lineTotal = (item) =>
  item.kind === "MIX"
    ? Number(item.packageSellingPrice || 0)
    : item.saleMode === "WHOLESALE"
      ? Number(item.wholesaleTotal || 0)
      : item.saleMode === "LOOSE"
        ? Number(item.looseQuantity || 0) * Number(item.loosePricePerUnit || 0)
        : Number(item.quantity || 0) * Number(item.packageSellingPrice || 0);
async function api(url, options) {
  const response = await checkoutFetch(url, options);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error);
  return json.data;
}

export default function SalesCheckoutHostV2() {
  const cacheScope = useSalesCacheScope();
  const [cart, setCart] = useState([]),
    [open, setOpen] = useState(false),
    [customerType, setCustomerType] = useState("WALK_IN"),
    [selected, setSelected] = useState(null),
    [query, setQuery] = useState(""),
    [results, setResults] = useState([]),
    [searching, setSearching] = useState(false),
    [searched, setSearched] = useState(false),
    [duplicate, setDuplicate] = useState(null),
    [discountType, setDiscountType] = useState("FIXED"),
    [, setDiscountValue] = useState(""),
    [payment, setPayment] = useState("CASH"),
    [cashReceived, setCashReceived] = useState(""),
    [splitCash, setSplitCash] = useState(""),
    [splitUpi, setSplitUpi] = useState(""),
    [newCreditLimit, setNewCreditLimit] = useState("0"),
    [reference, setReference] = useState(""),
    [saving, setSaving] = useState(false),
    [settings, setSettings] = useState(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [saleType, setSaleType] = useState("SALE");
  const [wholesaleDiscountEnabled, setWholesaleDiscountEnabled] = useState(false);
  const [cartCustomer, setCartCustomer] = useState(null);
  const [editingSale, setEditingSale] = useState(null);
  const openingRef = useRef(false);
  const submitRef = useRef(false);
  const lifetimeRef = useRef({active:true});
  useEffect(() => {
    const lifetime = lifetimeRef.current;
    lifetime.active = true;
    return () => { lifetime.active = false; };
  }, []);
  const [preparing, setPreparing] = useState(false);
  const [directPending, setDirectPending] = useState(false);
  const submitDirect = useEffectEvent(async () => {
    setDirectPending(false);
    try { await complete(null, true); }
    finally { openingRef.current = false; setPreparing(false); }
  });
  useEffect(() => {
    let active = true;
    if (directPending) queueMicrotask(() => { if (active) void submitDirect(); });
    return () => { active = false; };
  }, [directPending]);
  const directoryType = saleType === "WHOLESALE" || wholesaleDiscountEnabled ? "WHOLESALE" : "RETAIL";
  const [newGstin,setNewGstin]=useState("");
  const [fulfilment,setFulfilment]=useState("COUNTER"),[deliveryAddress,setDeliveryAddress]=useState(""),[deliveryStateCode,setDeliveryStateCode]=useState(""),[recipientStateCode,setRecipientStateCode]=useState(""),[discountReason,setDiscountReason]=useState("");
  const placeOfSupply=fulfilment==="DELIVERY"?(deliveryStateCode||settings?.store?.stateCode):customerType==="NEW"&&!newGstin?(recipientStateCode||settings?.store?.stateCode):selected&&!selected.gstin?(selected.stateCode||settings?.store?.stateCode):settings?.store?.stateCode||"";
  useEffect(() => {
    const handle = (event) => {
      const checkoutCart = event.detail?.cart || [];
      if (event.detail?.source !== "PROCEED_PAYMENT" || !checkoutCart.length)
        return;
      if (openingRef.current || submitRef.current) return;
      openingRef.current = true;
      setPreparing(true);
      let preselected = null;
      try {
        const saved = sessionStorage.getItem("oushadi-preselected-customer");
        if (saved) preselected = JSON.parse(saved);
      } catch {}
      const nextSaleType =
        event.detail?.saleType === "WHOLESALE" ? "WHOLESALE" : "SALE";
      if (nextSaleType === "WHOLESALE" || isWholesaleCustomer(preselected))
        preselected = null;
      const customerDiscount =
        nextSaleType === "WHOLESALE"
          ? Number(preselected?.defaultDiscount || 0)
          : 0;
      const wholesaleDiscount = event.detail?.wholesaleDiscountEnabled === true;
      const original = event.detail?.editingSale || null;
      setEditingSale(original);
      setWholesaleDiscountEnabled(wholesaleDiscount);
      setFulfilment("COUNTER");setDeliveryAddress("");setDeliveryStateCode("");setRecipientStateCode("");setDiscountReason("");
      setSaleType(nextSaleType);
      setCart(checkoutCart.map((item) => ({ ...item, discount: undefined })));
      setCustomerType(
        preselected
          ? "EXISTING"
          : nextSaleType === "WHOLESALE"
            ? "EXISTING"
            : "WALK_IN",
      );
      setSelected(preselected);
      setCustomerName(preselected?.name || "");
      setCustomerPhone(preselected?.phone || "");
      setQuery("");
      setResults([]);
      setDiscountValue(wholesaleDiscount ? String(event.detail?.wholesaleDiscountPercent || "") : "");
      setDiscountType("PERCENTAGE");
      const originalPayments = original?.payments || [];
      const originalMethod = originalPayments.length === 1 ? originalPayments[0].method : "SPLIT";
      setPayment(original ? originalMethod : "CASH");
      setCashReceived(originalMethod === "CASH" && original ? String(original.amountPaid || original.total) : "");
      setSplitCash(original ? String(originalPayments.filter(row => row.method === "CASH").reduce((sum, row) => sum + row.amount, 0)) : "");
      setSplitUpi(original ? String(originalPayments.filter(row => row.method === "UPI").reduce((sum, row) => sum + row.amount, 0)) : "");
      setNewCreditLimit("0");
      setReference(originalPayments.find(row => row.reference)?.reference || "");
      setDuplicate(null);
      const draft = event.detail?.cartCustomer || null;
      setCartCustomer(draft);
      if (draft) {
        const matching = draft.selected && (draft.selected.customerType === "WHOLESALE") === wholesaleDiscount
          ? draft.selected : null;
        setCustomerName(draft.name || "");
        setCustomerPhone(draft.phone || "");
        setSelected(matching);
        setCustomerType(matching ? "EXISTING" : draft.name?.trim() || draft.phone?.trim() ? "NEW" : "WALK_IN");
        setFulfilment(draft.fulfilment || "COUNTER");
        setDeliveryAddress(draft.deliveryAddress || "");
        setDeliveryStateCode(draft.deliveryStateCode || "");
      }
      (event.detail?.settings ? Promise.resolve(event.detail.settings) : api("/api/settings?view=sales"))
        .then((value) => {
          if (!lifetimeRef.current.active) return;
          setSettings(value);
          setDiscountType(
            wholesaleDiscount || customerDiscount > 0
              ? "PERCENTAGE"
              : value?.discount?.allowFixed === false &&
                  value?.discount?.allowPercentage !== false
                ? "PERCENTAGE"
                : "FIXED",
          );
          if (value?.checkout?.enabled === false && draft && !original) {
            if (!(value?.payments?.enabledMethods || ["CASH", "UPI"]).includes("CASH")) throw new Error("Enable Cash in Settings to use direct checkout.");
            setOpen(false);
            setDirectPending(true);
          } else {
            const enabled = checkoutPaymentOptions(value, nextSaleType === "WHOLESALE" && !original);
            setPayment(original && enabled.includes(originalMethod) ? originalMethod : enabled.includes("CASH") ? "CASH" : enabled[0] || "CASH");
            openingRef.current = false;
            setPreparing(false);
            setOpen(true);
          }
        })
        .catch((error) => { openingRef.current = false; setPreparing(false); toast.error(error.message || "Could not load checkout settings"); });
    };
    window.addEventListener("oushadi-open-checkout", handle);
    return () => window.removeEventListener("oushadi-open-checkout", handle);
  }, []);
  useEffect(() => {
    if (!open || saleType !== "WHOLESALE" || settings?._capabilities?.customerLookup !== true) return;
    if (customerType !== "EXISTING" || query.trim().length < 2) {
      queueMicrotask(() => {
        setResults([]);
        setSearched(false);
        setSearching(false);
      });
      return;
    }
    const controller = new AbortController(),
      timer = setTimeout(async () => {
        setSearching(true);
        try {
          const customerFilter =
            saleType === "WHOLESALE"
              ? "&customerType=WHOLESALE"
              : "&customerType=RETAIL";
          const found = await api(
            `/api/customers/search?q=${encodeURIComponent(query.trim())}${customerFilter}`,
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          setResults(found);
          setSearched(true);
        } catch (error) {
          if (!controller.signal.aborted) toast.error(error.message);
        } finally {
          if (!controller.signal.aborted) setSearching(false);
        }
      }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, customerType, query, saleType, settings]);
  const searchRetailCustomers = useCallback(async (name, phone, signal) => {
    if (settings?._capabilities?.customerLookup !== true) return [];
    const terms = [...new Set([name.trim(), phone.trim()].filter((term) => term.length >= 2))];
    const groups = await Promise.all(terms.map((term) => api(
      `/api/customers/search?q=${encodeURIComponent(term)}&customerType=${directoryType}&limit=50`,
      { signal },
    )));
    return [...new Map(groups.flat().map((customer) => [customer._id, customer])).values()];
  }, [directoryType, settings]);
  useEffect(() => {
    if (!open || cartCustomer || saleType === "WHOLESALE" || selected) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchRetailCustomers(customerName, customerPhone, controller.signal);
        if (controller.signal.aborted) return;
        setResults(found);
        setSearched(true);
      } catch (error) {
        if (!controller.signal.aborted) toast.error(error.message);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, cartCustomer, saleType, customerName, customerPhone, selected, searchRetailCustomers]);
  function updateCustomerField(field, value) {
    const name = field === "name" ? value : customerName;
    const phone = field === "phone" ? value : customerPhone;
    setCustomerName(name);
    setCustomerPhone(phone);
    setSelected(null);
    setResults([]);
    setSearched(false);
    setSearching(false);
    setCustomerType(name.trim() || phone.trim() ? "NEW" : "WALK_IN");
  }
  const subtotal = useMemo(
    () => amount(cart.reduce((sum, item) => sum + lineTotal(item), 0)),
    [cart],
  );
  const discountValid = !wholesaleDiscountEnabled || cart.every(item => {
    const value = Number(item.saleWholesaleDiscountPercent || 0);
    return Number.isFinite(value) && value >= 0 && value <= 100;
  });
  const pricing=useMemo(() => calculateSalePricing({
    consultationFeeEnabled: cartCustomer?.consultationFeeEnabled === true,
    consultationFee: cartCustomer?.consultationFee,
    treatmentFeeEnabled: cartCustomer?.treatmentFeeEnabled === true,
    treatmentFee: cartCustomer?.treatmentFee,
    wholesaleDiscount: wholesaleDiscountEnabled ? cart.map(item => item.saleWholesaleDiscountPercent || 0) : undefined,
    items:cart.map(item=>({...item,amount:lineTotal(item),gstRate:item.kind==="MIX"?settings?.gst?.defaultRate:item.gstRate,useDefaultGstRate:item.kind==="MIX"?true:item.useDefaultGstRate})),
    discount:{type:editingSale?.discountSummary?.discountType || "PERCENTAGE",value:editingSale?.discountSummary?.discountValue || 0,reason:discountReason},
    settings,currentUser:{role:settings?._capabilities?.role||"STAFF"},paymentMethod:payment,placeOfSupply
  }), [cart, cartCustomer, wholesaleDiscountEnabled, editingSale, discountReason, settings, payment, placeOfSupply]);
  const discount=pricing.totalDiscount,gstInvoice=pricing.gst,total=pricing.total,roundOff=pricing.roundOff,
    change = amount(Number(cashReceived || 0) - total),
    splitRemaining = amount(
      total - Number(splitCash || 0) - Number(splitUpi || 0),
    ),
    showCheckoutGst =
      settings?.gst?.enabled && settings.gst.showInCheckout !== false,
    detailedGst =
      showCheckoutGst &&
      settings?.gst?.showDetailedBreakdown !== false &&
      settings?.gst?.displayStyle !== "COMPACT";
  const creditLimit = amount(
      customerType === "EXISTING"
        ? selected?.creditLimit
        : customerType === "NEW"
          ? newCreditLimit
          : 0,
    ),
    outstandingAmount = amount(
      customerType === "EXISTING" ? selected?.outstandingAmount : 0,
    ),
    availableCredit = amount(
      Math.max(0, creditLimit - outstandingAmount),
    ),
    creditValid =
      saleType === "WHOLESALE" &&
      customerType !== "WALK_IN" &&
      (customerType !== "EXISTING" || Boolean(selected)) &&
      creditLimit > 0 &&
      total > 0 &&
      total <= availableCredit;
  const paymentOptions = checkoutPaymentOptions(settings, saleType === "WHOLESALE" && !editingSale);
  let paymentError = "";
  try {
    if (!paymentOptions.includes(payment)) throw new Error("Select an enabled payment method");
    validateSalePayments(settings, checkoutPayments(payment, total, {splitCash, splitUpi, reference}), total, payment === "CREDIT");
  } catch (error) { paymentError = error.message; }
  const paymentValid = discountValid && !paymentError && (payment === "CASH"
    ? Number.isFinite(Number(cashReceived)) && Number(cashReceived) >= total
    : payment === "CREDIT" ? creditValid : true);
  const referenceRequired = settings?.payments?.[payment === "SPLIT" ? "upi" : payment.toLowerCase()]?.requireReference === true;
  async function findDuplicate(form) {
    if (settings?._capabilities?.customerLookup !== true) return null;
    const phone = String(form.phone || "").trim(),
      email = String(form.email || "")
        .trim()
        .toLowerCase();
    for (const value of [phone, email]) {
      if (value.length < 2) continue;
      const matches = await api(
        `/api/customers/search?q=${encodeURIComponent(value)}`,
      );
      const match = matches.find(
        (customer) =>
          (phone && customer.phone === phone) ||
          (email && customer.email === email),
      );
      if (match) return match;
    }
    return null;
  }
  async function complete(event, direct = false) {
    event?.preventDefault();
    const release = acquireCheckoutSubmit(submitRef);
    if (!release) return;
    setSaving(true);
    try {
    if (customerType === "EXISTING" && !selected)
      return toast.error("Select an existing customer");
    if (directoryType === "RETAIL" && isWholesaleCustomer(selected)) {
      setSelected(null);
      return toast.error("Select a retail customer for this sale.");
    }
    if (!paymentValid && !direct)
      return toast.error(
        paymentError || (payment === "CASH"
          ? "Cash received cannot be less than the total"
          : payment === "CREDIT"
            ? creditLimit <= 0
              ? "Set a customer credit limit before using credit"
              : `Credit limit exceeded. Available credit is ${money(availableCredit)}`
          : "Split payment must equal the total"),
      );
    if (
      saleType === "WHOLESALE" &&
      customerType === "EXISTING" &&
      !isWholesaleCustomer(selected)
    ) {
      setSelected(null);
      return toast.error(
        "Select a wholesale customer. This customer is configured as retail.",
      );
    }
    const form = event ? Object.fromEntries(new FormData(event.currentTarget)) : {};
    if(pricing.validationErrors.length)return toast.error(pricing.validationErrors[0]);
    if(fulfilment==="DELIVERY"&&(!deliveryAddress.trim()||!deliveryStateCode))return toast.error("Enter delivery address and state");
    const items = cart.map((item) =>
      isExternalPurchase(item) ? { itemSource: item.itemSource, inventoryTracked: false, productId: item.productId || null,
        externalPurchaseId: item.externalPurchaseId, name: item.name, packageType: item.packageType,
        quantity: item.quantity, unitPrice: item.packageSellingPrice, purchaseCost: item.purchaseCost,
        externalSupplierName: item.externalSupplierName, externalPurchasePaymentMethod: item.externalPurchasePaymentMethod,
        externalPurchaseNotes: item.externalPurchaseNotes, saleWholesaleDiscountPercent: wholesaleDiscountEnabled ? item.saleWholesaleDiscountPercent || 0 : 0,
        billedLineIndex: item.billedLineIndex } : item.kind === "MIX"
        ? {
            kind: "MIX",
            name: item.name,
            packageType: item.packageType,
            packagingPrice: item.packagingPrice,
            ingredients: item.ingredients.map((ingredient) => ({
              productId: ingredient._id,
              baseQuantity: ingredient.baseQuantity,
            })),
            billedLineIndex: item.billedLineIndex,
          }
        : item.saleMode === "WHOLESALE"
          ? {
              kind: "PRODUCT",
              productId: item.productId,
              saleMode: "WHOLESALE",
              sellBy: item.sellBy,
              quantity: item.quantity,
              manualFreeQuantity: item.manualFreeQuantity,
              manualFreeReason: item.manualFreeReason,
              discount: item.discount,
              billedLineIndex: item.billedLineIndex,
            }
          : {
              kind: "PRODUCT",
              productId: item.productId || String(item._id).split("-")[0],
              saleMode: item.saleMode,
              quantity: item.quantity,
              baseQuantity: item.looseQuantity,
              freeQuantity: wholesaleDiscountEnabled ? item.freeQuantity || 0 : 0,
              saleWholesaleDiscountPercent: wholesaleDiscountEnabled ? item.saleWholesaleDiscountPercent || 0 : 0,
              openPackageCounts: item.openPackageCounts,
              billedLineIndex: item.billedLineIndex,
            },
    );
    const payments = checkoutPayments(payment, total, {splitCash, splitUpi, reference});
    const newCustomer =
      customerType === "NEW"
        ? saleType === "WHOLESALE"
          ? {
              name: form.customerName,
              phone: form.phone,
              email: form.email,
              address: form.billingAddress,
              customerType: "WHOLESALE",
              businessName: form.businessName,
              gstin: form.gstin,
              stateCode:recipientStateCode,
              billingAddress: form.billingAddress,
              shippingAddress: form.shippingAddress,
              creditLimit: form.creditLimit,
              defaultDiscount: form.defaultDiscount,
              notes: form.notes,
            }
          : {
              name: form.customerName,
              phone: form.phone,
              email: form.email,
              address: form.address,
              customerType: "RETAIL",
              gstin:form.retailGstin,stateCode:recipientStateCode,
            }
        : undefined;
      const saleRequest = {
        items,
        ...(editingSale ? { editSaleId: editingSale._id, editVersion: editingSale.updatedAt, editRevision: Number(editingSale.editRevision || 0) } : {}),
        saleType, skipCheckout: direct,
        doctorName: cartCustomer ? cartCustomer.doctorName : form.doctorName,
        discountType: editingSale?.discountSummary?.discountType || discountType,
        discountValue: editingSale?.discountSummary?.discountValue || 0,
        wholesaleDiscountEnabled,
        consultationFeeEnabled: cartCustomer?.consultationFeeEnabled === true,
        consultationFee: cartCustomer?.consultationFee,
        treatmentFeeEnabled: cartCustomer?.treatmentFeeEnabled === true,
        treatmentFee: cartCustomer?.treatmentFee,
        supplyContext:{fulfilment,deliveryAddress,deliveryStateCode},
        discountReason, payments, credit: payment === "CREDIT",
      };
      const intent = JSON.stringify({ ...saleRequest, cacheScope, customerType, customerId: selected?._id, customer: newCustomer, customerName, customerPhone });
      // A committed-but-interrupted NEW customer may now exist. Retry the exact
      // original request before looking it up again or changing its body/key.
      const retryBody = pendingCheckoutBody(intent);
      if (!retryBody && saleType === "WHOLESALE" && customerType === "NEW") {
        const match = await findDuplicate(form);
        if (match) { setDuplicate(match); return; }
      }
      let requestBody = retryBody;
      if (!requestBody) {
      const matches = saleType !== "WHOLESALE" && !selected
        ? await searchRetailCustomers(customerName, customerPhone) : [];
      if (saleType !== "WHOLESALE") setResults(matches);
      const customerDetails = saleType === "WHOLESALE"
        ? { customerType, customerId: selected?._id, customer: newCustomer }
        : resolveCheckoutCustomer(customerName, customerPhone, matches, selected, directoryType);
      requestBody = JSON.stringify({ ...saleRequest, ...customerDetails });
      }
      if (!lifetimeRef.current.active) return;
      const completed = await api("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestBody,
        checkoutIntent: intent,
      });
      if (!lifetimeRef.current.active) return;
      sessionStorage.removeItem("oushadi-preselected-customer");
      setOpen(false);
      window.dispatchEvent(new CustomEvent("oushadi-sale-complete", { detail: { edited: Boolean(editingSale) } }));
      if (editingSale) toast.success(`Sale ${completed.invoiceNumber} updated`);
      window.dispatchEvent(
        new CustomEvent("oushadi-sale-success", {
          detail: { sale: completed },
        }),
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      release();
      setSaving(false);
    }
  }
  function chooseType(type) {
    if (saleType === "WHOLESALE" && type === "WALK_IN")
      return toast.error("Wholesale sales require a wholesale customer");
    setCustomerType(type);
    setSelected(null);
    setDuplicate(null);
    setQuery("");
    setResults([]);
  }
  function chooseExisting(customer) {
    if (directoryType === "RETAIL" && isWholesaleCustomer(customer))
      return toast.error("Select a retail customer for this sale.");
    if (directoryType === "WHOLESALE" && !isWholesaleCustomer(customer))
      return toast.error(
        "Select a wholesale customer. This customer is configured as retail.",
      );
    setSelected(customer);
    setCustomerName(customer.name || "");
    setCustomerPhone(customer.phone || "");
    setCustomerType("EXISTING");
    setDuplicate(null);
  }
  const cashSuggestions = [...new Set([total, ...[10, 50, 100, 500, 1000, 2000].map((step) => Math.ceil(total / step) * step)])]
    .filter((value) => value > 0)
    .slice(0, 4);
  return (
    <>
      {preparing && <div className="fixed inset-0 z-[110] grid place-items-center bg-black/20" role="status" aria-live="polite"><div className="card flex items-center gap-3 p-5 font-semibold"><LoadingShimmer className="loading-shimmer-icon" size={20} />Processing payment…</div></div>}
      {open && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4"
          onMouseDown={(event) =>
            event.target === event.currentTarget && !saving && setOpen(false)
          }
        >
          <form
            onSubmit={complete}
            className={`card checkout-dialog flex max-h-[94dvh] w-full ${cartCustomer ? "max-w-lg" : "max-w-5xl"} flex-col overflow-hidden !p-0`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
          >
            <fieldset disabled={saving} className="contents">
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--line)] px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--green)]">
                  {editingSale ? "Save edited sale" : "Checkout"}
                </p>
                <h2
                  id="checkout-title"
                  className="text-xl font-extrabold sm:text-2xl"
                >
                  {cartCustomer ? "Payment" : "Customer & payment"}
                </h2>
              </div>
              <button
                type="button"
                className="checkout-close"
                disabled={saving}
                onClick={() => setOpen(false)}
                aria-label="Close checkout"
              >
                <X size={19} />
              </button>
            </header>
            <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${cartCustomer ? "" : "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]"}`}>
              {!cartCustomer && <section className="min-w-0 p-5 sm:p-6">
                <h3 className="checkout-heading"><UserRound size={16} />Customer</h3>
                {saleType !== "WHOLESALE" ? (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className="label">Customer name</span>
                        <input className="field" value={customerName} disabled={saving}
                          onChange={(event) => updateCustomerField("name", event.target.value)}
                          placeholder="Enter name" autoComplete="off" />
                      </label>
                      <label>
                        <span className="label">Phone number</span>
                        <input className="field" type="tel" value={customerPhone} disabled={saving}
                          pattern="[0-9+ ()-]{7,18}" title="Enter a valid phone number"
                          onChange={(event) => updateCustomerField("phone", event.target.value)}
                          placeholder="Enter number" autoComplete="off" />
                      </label>
                    </div>
                    <p className="text-xs text-[var(--muted)]" aria-live="polite">
                      {selected ? `Existing customer: ${selected.name}`
                        : !customerName.trim() && !customerPhone.trim() ? "Leave blank for a walk-in sale."
                        : searching ? "Searching customers…"
                        : "Matching customers are linked at payment. Unmatched details are saved as a new customer."}
                    </p>
                    {!selected && results.length > 0 && (
                      <div className="max-h-48 space-y-2 overflow-y-auto">
                        {results.map((customer) => (
                          <button type="button" key={customer._id} disabled={saving}
                            onClick={() => chooseExisting(customer)}
                            className="checkout-result justify-between">
                            <span><strong className="block text-sm">{customer.name}</strong>
                              <span className="text-xs text-[var(--muted)]">{customer.phone || "No phone"}</span></span>
                            <span className="text-xs font-bold text-[var(--green)]">Select</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                <label className="label" htmlFor="checkout-customer-type">
                  Customer
                </label>
                <select
                  id="checkout-customer-type"
                  className="field"
                  value={customerType}
                  onChange={(event) => chooseType(event.target.value)}
                  disabled={saving}
                >
                  {(saleType === "WHOLESALE"
                    ? [
                        ["EXISTING", "Existing wholesale"],
                        ["NEW", "New wholesale"],
                      ]
                    : [
                        ["WALK_IN", "Walk-in"],
                        ["EXISTING", "Existing"],
                        ["NEW", "New customer"],
                      ]
                  ).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {customerType === "WALK_IN" && (
                  <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
                    <span className="grid size-10 place-items-center rounded-xl bg-white text-[var(--green)]">
                      <UserRound size={19} />
                    </span>
                    <h3 className="mt-4 font-extrabold">Walk-in customer</h3>
                    <p className="mt-1 text-sm text-emerald-800">
                      Fast checkout without saving customer information.
                    </p>
                  </div>
                )}
                {customerType === "EXISTING" && (
                  <div className="mt-4">
                    {selected ? (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                        <p className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700">
                          <Check size={15} />
                          Customer selected
                        </p>
                        <h3 className="mt-3 text-lg font-extrabold">
                          {selected.name}
                        </h3>
                        {selected.businessName && (
                          <p className="text-sm font-bold">
                            {selected.businessName}
                          </p>
                        )}
                        <p className="mt-1 text-sm text-[var(--muted)]">
                          {selected.phone || "No phone"}
                        </p>
                        <p className="text-sm text-[var(--muted)]">
                          {selected.email || "No email"}
                        </p>
                        {selected.gstin && (
                          <p className="mt-1 text-xs font-bold text-[var(--muted)]">
                            GSTIN: {selected.gstin}
                          </p>
                        )}
                        {(selected.billingAddress || selected.address) && (
                          <p className="mt-2 text-sm">
                            {selected.billingAddress || selected.address}
                          </p>
                        )}
                        {saleType === "WHOLESALE" && (
                          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-white/70 p-3 text-sm">
                            <span>
                              <small className="block text-[var(--muted)]">
                                Outstanding
                              </small>
                              <strong>{money(outstandingAmount)}</strong>
                            </span>
                            <span>
                              <small className="block text-[var(--muted)]">
                                Available credit
                              </small>
                              <strong>{money(availableCredit)}</strong>
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          className="btn mt-4"
                          onClick={() => setSelected(null)}
                        >
                          Change customer
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <Search
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                            size={18}
                          />
                          <input
                            autoFocus
                            className="field !pl-10"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={
                              saleType === "WHOLESALE"
                                ? "Search name, business, GSTIN, phone…"
                                : "Search name, phone, or email…"
                            }
                          />
                        </div>
                        {query.length < 2 && (
                          <p className="mt-3 text-sm text-[var(--muted)]">
                            Enter at least 2 characters to search.
                          </p>
                        )}
                        {searching && (
                          <div className="mt-4 flex items-center gap-2 text-sm text-[var(--muted)]">
                            <LoadingShimmer className="loading-shimmer-icon" size={16} />
                            Searching customers…
                          </div>
                        )}
                        {!searching && results.length > 0 && (
                          <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                            {results.map((customer) => (
                              <button
                                type="button"
                                key={customer._id}
                                onClick={() => chooseExisting(customer)}
                                className="checkout-result"
                              >
                                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--green-soft)] font-extrabold text-[var(--green)]">
                                  {customer.name.slice(0, 2).toUpperCase()}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <strong className="block truncate text-sm">
                                    {customer.name}
                                  </strong>
                                  {customer.businessName && (
                                    <span className="block truncate text-xs font-bold">
                                      {customer.businessName}
                                    </span>
                                  )}
                                  <span className="block truncate text-xs text-[var(--muted)]">
                                    {customer.phone || "No phone"} ·{" "}
                                    {customer.email ||
                                      customer.gstin ||
                                      "No email"}
                                  </span>
                                </span>
                                <span className="text-xs font-extrabold text-[var(--green)]">
                                  Select
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {!searching && searched && !results.length && (
                          <div className="mt-4 rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--panel-soft)] p-5 text-center">
                            <p className="font-extrabold">No customer found</p>
                            <button
                              type="button"
                              className="btn mt-3"
                              onClick={() => chooseType("NEW")}
                            >
                              <Plus size={15} />
                              {saleType === "WHOLESALE"
                                ? "Add new wholesale customer"
                                : "Add as new customer"}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
                  </>
                )}
                {saleType !== "WHOLESALE" && (
                  <label className="mt-4 block">
                    <span className="label">Doctor name</span>
                    <input
                      className="field"
                      name="doctorName"
                      maxLength={120}
                      placeholder="Enter prescribing doctor name"
                      autoComplete="off"
                    />
                  </label>
                )}
                <h3 className="checkout-heading mt-7"><Truck size={16} />Fulfilment</h3>
                <div className="grid gap-3">
                  <label><span className="label">Fulfilment</span><select className="field" value={fulfilment} onChange={e=>setFulfilment(e.target.value)}><option value="COUNTER">Counter sale</option><option value="DELIVERY">Delivery of goods</option></select></label>
                  {fulfilment==="DELIVERY"&&<><label><span className="label">Delivery address</span><textarea className="field" value={deliveryAddress} onChange={e=>setDeliveryAddress(e.target.value)} required/></label><label><span className="label">Delivery state</span><select className="field" value={deliveryStateCode} onChange={e=>setDeliveryStateCode(e.target.value)} required><option value="">Select state</option>{GST_STATES.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label></>}
                </div>
                {saleType === "WHOLESALE" && customerType === "NEW" && (
                  <div className="mt-4 space-y-3">
                    <label>
                      <span className="label">Customer name *</span>
                      <input
                        autoFocus
                        className="field"
                        name="customerName"
                        required
                      />
                    </label>
                    {saleType === "WHOLESALE" && (
                      <label>
                        <span className="label">Business name</span>
                        <input className="field" name="businessName" />
                      </label>
                    )}
                    <label><span className="label">Customer state</span><select className="field" value={recipientStateCode} onChange={e=>setRecipientStateCode(e.target.value)}><option value="">Not recorded</option>{GST_STATES.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
                    {saleType!=="WHOLESALE"&&<label><span className="label">GSTIN (registered customer only)</span><input className="field uppercase" name="retailGstin" value={newGstin} onChange={e=>setNewGstin(e.target.value.toUpperCase())} maxLength={15}/></label>}
                    <label>
                      <span className="label">Phone</span>
                      <input
                        className="field"
                        name="phone"
                        type="tel"
                        pattern="[0-9+ ()-]{7,18}"
                        title="Enter a valid phone number"
                      />
                    </label>
                    <label>
                      <span className="label">Email</span>
                      <input className="field" name="email" type="email" />
                    </label>
                    {saleType === "WHOLESALE" ? (
                      <>
                        <label>
                          <span className="label">GSTIN</span>
                          <input
                            className="field uppercase"
                            name="gstin" value={newGstin} onChange={e=>setNewGstin(e.target.value.toUpperCase())}
                            maxLength={15}
                            placeholder="Optional"
                          />
                        </label>
                        <label>
                          <span className="label">Billing address</span>
                          <textarea
                            className="field min-h-20"
                            name="billingAddress"
                          />
                        </label>
                        <label>
                          <span className="label">Shipping address</span>
                          <textarea
                            className="field min-h-20"
                            name="shippingAddress"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <label>
                            <span className="label">Credit limit</span>
                            <input
                              className="field"
                              name="creditLimit"
                              type="number"
                              min="0"
                              step=".01"
                              value={newCreditLimit}
                              onChange={(event) =>
                                setNewCreditLimit(event.target.value)
                              }
                            />
                          </label>
                          <label>
                            <span className="label">Default discount %</span>
                            <input
                              className="field"
                              name="defaultDiscount"
                              type="number"
                              min="0"
                              max="100"
                              step=".01"
                              defaultValue="0"
                            />
                          </label>
                        </div>
                        <label>
                          <span className="label">Notes</span>
                          <textarea className="field min-h-16" name="notes" />
                        </label>
                      </>
                    ) : (
                      <label>
                        <span className="label">Address</span>
                        <textarea className="field min-h-20" name="address" />
                      </label>
                    )}
                    {duplicate && (
                      <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
                        <p className="text-[13px] font-semibold text-orange-700">
                          Customer already exists
                        </p>
                        <strong className="mt-2 block">{duplicate.name}</strong>
                        <p className="text-sm text-[var(--muted)]">
                          {duplicate.phone}{" "}
                          {duplicate.email && `· ${duplicate.email}`}
                        </p>
                        {saleType !== "WHOLESALE" ||
                        isWholesaleCustomer(duplicate) ? (
                          <button
                            type="button"
                            className="btn mt-3"
                            onClick={() => chooseExisting(duplicate)}
                          >
                            Use existing customer
                          </button>
                        ) : (
                          <p className="mt-2 text-sm font-bold text-orange-800">
                            This record is a retail customer. Change it to
                            wholesale in Customers before using it here.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>}
              <section className={`checkout-pay min-w-0 p-5 sm:p-6 ${cartCustomer ? "" : "lg:border-l lg:border-[var(--line)]"}`}>
                <div className="checkout-slip">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-semibold text-[var(--muted)]">Bill</p>
                    <p className="text-sm text-[var(--muted)]">{cart.length} {cart.length === 1 ? "item" : "items"}</p>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    {wholesaleDiscountEnabled && cart.filter(item => item.saleMode !== "WHOLESALE" && Number(item.freeQuantity) > 0).map(item => (
                      <div key={item._id} className="flex justify-between gap-2 text-[var(--green)]"><span>{item.name} · Free</span><strong>{item.freeQuantity} {item.saleMode === "LOOSE" ? item.looseUnit || item.baseUnit : item.packageType}</strong></div>
                    ))}
                    <div className="checkout-row">
                      <span>Subtotal</span>
                      <strong>{money(subtotal)}</strong>
                    </div>
                    {pricing.consultationFee > 0 && <div className="checkout-row"><span>Consultation fee</span><strong>{money(pricing.consultationFee)}</strong></div>}
                    {pricing.treatmentFee > 0 && <div className="checkout-row"><span>Treatment fee</span><strong>{money(pricing.treatmentFee)}</strong></div>}
                    {!cartCustomer && <label className="flex cursor-pointer items-center gap-2 py-1 font-semibold">
                      <input type="checkbox" checked={wholesaleDiscountEnabled}
                        onChange={(event) => { setWholesaleDiscountEnabled(event.target.checked); setDiscountType("PERCENTAGE"); setDiscountValue(""); }} />
                      Wholesale
                    </label>}
                    {wholesaleDiscountEnabled && cart.map((item, index) => item.kind === "PRODUCT" && item.saleMode !== "WHOLESALE" ? (
                      <label key={item._id || index} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate">{item.name} <span className="text-[var(--muted)]">discount %</span></span>
                        <input type="number" className="field !min-h-9 !w-24 text-right" min="0" max="100" step="0.01"
                          aria-label={`Wholesale discount percentage for ${item.name}`} value={item.saleWholesaleDiscountPercent ?? ""} placeholder="0"
                          onChange={event => { const value = event.target.value; setCart(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, saleWholesaleDiscountPercent: value } : row)); }} />
                      </label>
                    ) : null)}
                    {wholesaleDiscountEnabled && discount > 0 && <div className="checkout-row text-[var(--green)]"><span>Product discounts</span><strong>-{money(discount)}</strong></div>}
                    {settings?.roundOff?.enabled && (
                      <div className="checkout-row">
                        <span>Round off</span>
                        <strong>{money(roundOff)}</strong>
                      </div>
                    )}
                    {showCheckoutGst && (
                      <div className="space-y-2 border-t border-dashed border-[var(--line-strong)] pt-2 text-[13px] text-[var(--muted)]">
                        {detailedGst ? (
                          <>
                            <div className="checkout-row">
                              <span>Taxable amount</span>
                              <strong>{money(gstInvoice.taxableSubtotal)}</strong>
                            </div>
                            {gstInvoice.interstate ? (
                              <div className="checkout-row">
                                <span>IGST</span>
                                <strong>{money(gstInvoice.igst)}</strong>
                              </div>
                            ) : (
                              <>
                                <div className="checkout-row">
                                  <span>CGST</span>
                                  <strong>{money(gstInvoice.cgst)}</strong>
                                </div>
                                <div className="checkout-row">
                                  <span>{gstInvoice.taxType==="CGST_UTGST"?"UTGST":"SGST"}</span>
                                  <strong>{money(gstInvoice.taxType==="CGST_UTGST"?gstInvoice.utgst:gstInvoice.sgst)}</strong>
                                </div>
                              </>
                            )}
                          </>
                        ) : (
                          <div className="checkout-row">
                            <span>GST</span>
                            <strong>{money(gstInvoice.tax)}</strong>
                          </div>
                        )}
                        <p className="text-xs">
                          {gstInvoice.taxType === "IGST"
                            ? "Interstate, IGST."
                            : "Intrastate, CGST + SGST."}{" "}
                          Prices are GST{" "}
                          {gstInvoice.priceMode === "INCLUSIVE"
                            ? "inclusive"
                            : "exclusive"}
                          .
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="checkout-total">
                    <span>Total</span>
                    <strong>{money(total)}</strong>
                  </div>
                </div>
                <p className="label mt-6">Payment method</p>
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${paymentOptions.length <= 4 ? paymentOptions.length : 3}, minmax(0, 1fr))` }} role="group" aria-label="Payment method">
                  {paymentOptions.map(value => {
                    const [label, Icon] = PAYMENT_META[value] || [value, WalletCards];
                    return (
                      <button
                        type="button"
                        key={value}
                        disabled={saving}
                        aria-pressed={payment === value}
                        onClick={() => setPayment(value)}
                        className="checkout-pay-tile"
                      >
                        <Icon size={19} aria-hidden="true" />
                        {label}
                      </button>
                    );
                  })}
                </div>
                {payment === "CASH" && (
                  <div className="checkout-panel">
                    <div className="checkout-row text-sm">
                      <span className="text-[var(--muted)]">
                        {editingSale ? "Revised total" : "Amount due"}
                      </span>
                      <strong>{money(total)}</strong>
                    </div>
                    <label className="mt-3 block">
                      <span className="label">{editingSale ? "Total cash recorded (including already paid)" : "Cash received"}</span>
                      <input
                        className="field checkout-cash-input"
                        type="number"
                        inputMode="decimal"
                        min={total}
                        step=".01"
                        value={cashReceived}
                        onChange={(event) =>
                          setCashReceived(event.target.value)
                        }
                        placeholder="₹ 0"
                      />
                    </label>
                    {!editingSale && cashSuggestions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Quick cash amounts">
                        {cashSuggestions.map((value, index) => (
                          <button
                            type="button"
                            key={value}
                            className="checkout-chip"
                            aria-pressed={Number(cashReceived) === value}
                            onClick={() => setCashReceived(String(value))}
                          >
                            {index === 0 ? "Exact" : money(value)}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className={`checkout-change ${cashReceived !== "" && change < 0 ? "checkout-change-short" : ""}`} aria-live="polite">
                      <span>{cashReceived !== "" && change < 0 ? "Short by" : "Change to return"}</span>
                      <strong>{money(Math.abs(change < 0 && cashReceived !== "" ? change : Math.max(change, 0)))}</strong>
                    </div>
                    {cashReceived !== "" && change < 0 && (
                      <p className="mt-2 text-xs font-bold text-[var(--red)]">
                        Cash received is less than the amount due.
                      </p>
                    )}
                  </div>
                )}
                {["UPI", "BANK", "CARD"].includes(payment) && (
                  <div className="checkout-panel">
                    <div className="checkout-row text-sm">
                      <span className="text-[var(--muted)]">{PAYMENT_META[payment]?.[0] || payment} amount</span>
                      <strong>{money(total)}</strong>
                    </div>
                    <label className="mt-3 block">
                      <span className="label">
                        Transaction / reference ID ({referenceRequired ? "required" : "optional"})
                      </span>
                      <input
                        className="field"
                        value={reference}
                        required={referenceRequired}
                        onChange={(event) => setReference(event.target.value)}
                      />
                    </label>
                  </div>
                )}
                {payment === "SPLIT" && (
                  <div className="checkout-panel">
                    <div className="checkout-row text-sm">
                      <span className="text-[var(--muted)]">Total</span>
                      <strong>{money(total)}</strong>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <label>
                        <span className="label">Cash</span>
                        <input
                          className="field"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step=".01"
                          value={splitCash}
                          onChange={(event) => setSplitCash(event.target.value)}
                        />
                      </label>
                      <label>
                        <span className="label">UPI</span>
                        <input
                          className="field"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step=".01"
                          value={splitUpi}
                          onChange={(event) => setSplitUpi(event.target.value)}
                        />
                      </label>
                    </div>
                    <label className="mt-3 block">
                      <span className="label">UPI reference ({referenceRequired ? "required" : "optional"})</span>
                      <input
                        className="field"
                        value={reference}
                        required={referenceRequired}
                        onChange={(event) => setReference(event.target.value)}
                      />
                    </label>
                    <div className={`checkout-change ${Math.abs(splitRemaining) < 0.01 ? "" : "checkout-change-short"}`}>
                      <span>Remaining</span>
                      <strong>{money(splitRemaining)}</strong>
                    </div>
                  </div>
                )}
                {payment === "CREDIT" && (
                  <div className="checkout-panel !border-amber-200 !bg-amber-50">
                    <div className="checkout-row text-sm">
                      <span>Invoice on credit</span>
                      <strong>{money(total)}</strong>
                    </div>
                    <div className="checkout-row mt-2 text-sm">
                      <span>Available before sale</span>
                      <strong>{money(availableCredit)}</strong>
                    </div>
                    <div className="checkout-row mt-3 border-t border-dashed border-amber-300 pt-3">
                      <strong>Outstanding after sale</strong>
                      <strong>{money(outstandingAmount + total)}</strong>
                    </div>
                    {!creditValid && (
                      <p className="mt-3 text-xs font-bold text-[var(--red)]">
                        {customerType === "EXISTING" && !selected
                          ? "Select a wholesale customer first."
                          : creditLimit <= 0
                            ? "Set a credit limit for this wholesale customer."
                            : `This invoice exceeds the available credit by ${money(total - availableCredit)}.`}
                      </p>
                    )}
                  </div>
                )}
                {editingSale && <div className="checkout-panel text-sm">
                  <p className="font-bold">Already paid: {money(editingSale.amountPaid || editingSale.total)}</p>
                  <p className="mt-1">{total >= Number(editingSale.amountPaid || editingSale.total) ? "Additional amount to collect" : "Amount to refund"}: {money(Math.abs(total - Number(editingSale.amountPaid || editingSale.total)))}</p>
                  <p className="mt-2 text-xs text-[var(--muted)]">Record the full revised payment breakdown, including the amount already paid.</p>
                </div>}
              </section>
            </div>
            <footer className="checkout-footer">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--muted)]">{payment === "CREDIT" ? "On credit" : editingSale ? "Revised total" : "Amount due"}</p>
                <p className="truncate text-xl font-extrabold tabular-nums">{money(total)}</p>
              </div>
              <button
                disabled={saving || !paymentValid}
                className="btn btn-primary min-h-12 flex-1 text-base sm:flex-none sm:min-w-64"
              >
                {saving ? (
                  <LoadingShimmer className="loading-shimmer-icon" size={18} />
                ) : (
                  <WalletCards size={18} />
                )}{" "}
                {saving
                  ? "Processing payment…"
                  : editingSale ? `Save changes · ${money(total)}`
                  : payment === "CREDIT"
                    ? `Complete ${money(total)} credit sale`
                    : `Complete ${money(total)} payment`}
              </button>
            </footer>
            </fieldset>
          </form>
        </div>
      )}
    </>
  );
}
