import React, { useState, useEffect } from "react";
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  Wrench,
  Settings,
  User,
  FileText,
  ChevronRight,
  Printer,
  QrCode,
  Mail,
  Download,
  Send,
  Link,
  Copy,
  Mic,
  MicOff,
  MessageCircle,
  CreditCard,
  ShoppingCart,
  Landmark,
  Check,
  Save
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Pagination } from "../components/Pagination";
import { WhatsAppSendModal } from "../components/WhatsAppSendModal";
import { PaytrPaymentModal } from "../components/PaytrPaymentModal";
import { ServiceTicketFormModal } from "../components/ServiceTicketFormModal";
import { QuantityInput } from "../components/QuantityInput";
import { buildArizaWhatsAppMessage } from "../lib/whatsapp";
import {
  ServiceTicket,
  ServiceTicketStatus,
  ServiceMaterial,
  Customer,
  Product,
  Personnel,
  CustomerTransaction,
  CashTransaction,
  Order,
  OrderItem,
  OrderStatus,
} from "../types";
import { useAppStore } from "../lib/store";
import {
  isProductActive,
  isCustomerActive,
  getActiveProducts,
  getActiveCustomers,
  findPassiveProducts,
  PASSIVE_PRODUCT_MESSAGE,
  PASSIVE_CUSTOMER_MESSAGE,
} from "../lib/statusUtils";
import { hasPermission } from "../lib/permissions";
import toast from "react-hot-toast";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { defaultTemplates, parseEmailTemplate } from "../lib/emailUtils";
import { copyToClipboard } from '../lib/utils';
import { confirmAction } from '../lib/confirmDialog';
import { useSpeechRecognition } from '../lib/useSpeechRecognition';

const INITIAL_FORM: Partial<ServiceTicket> = {
  customerId: "",
  deviceType: "",
  deviceInfo: "",
  serialNumber: "",
  issueDescription: "",
  priority: "Normal",
  personnelId: "",
  materialsUsed: [],
  laborFee: 0,
  taxRate: 20,
  maintenancePeriodMonths: undefined,
};

export const Ariza: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => u.id === localStorage.getItem('esila_user_id')) || store.users[0];
  const canView = hasPermission(currentUser, 'ariza', 'view');
  const canCreate = hasPermission(currentUser, 'ariza', 'create');
  const canEdit = hasPermission(currentUser, 'ariza', 'edit');
  const canDelete = hasPermission(currentUser, 'ariza', 'delete');

  const serviceTickets = store.serviceTickets;
  const customers = store.customers;
  const products = store.products;
  const personnel = store.personnel;

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTicketIds, setSelectedTicketIds] = useState<Set<string>>(
    new Set(),
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [paytrTicketModal, setPaytrTicketModal] = useState<ServiceTicket | null>(null);
  const [copiedCompanyIban, setCopiedCompanyIban] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "all" | "maintenance" | "checklist"
  >("all");

  // Automatically resolve company Bank / IBAN from Firma Ayarları, falling back to the first company bank account with IBAN
  const resolvedCompanyBank = (() => {
    const settingsIban = String(store.settings?.iban || "").trim();
    const settingsBank = String(store.settings?.bankName || "").trim();
    const companyName = String(store.settings?.companyName || "").trim();
    if (settingsIban) {
      return { companyName, bankName: settingsBank, iban: settingsIban };
    }
    const fallbackBank = (store.bankAccounts || []).find(
      (b) => String(b?.iban || "").trim().length > 0
    );
    return {
      companyName,
      bankName: settingsBank || String(fallbackBank?.bankName || fallbackBank?.accountName || "").trim(),
      iban: String(fallbackBank?.iban || "").trim(),
    };
  })();

  const [formData, setFormData] =
    useState<Partial<ServiceTicket>>(INITIAL_FORM);
  const [selectedTicket, setSelectedTicket] = useState<ServiceTicket | null>(
    null,
  );
  const [waTicketModal, setWaTicketModal] = useState<{
    recipientName: string;
    phone: string;
    entityId: string;
    message: string;
    presets?: { label: string; body: string }[];
  } | null>(null);
  const [waBulkOpen, setWaBulkOpen] = useState(false);

  const openTicketWhatsApp = (ticket: ServiceTicket) => {
    const customer = customers.find((c) => c.id === ticket.customerId);
    const shortId = ticket.id.length > 20 ? ticket.id.split("-")[0].toUpperCase() : ticket.id;
    const companyName = store.settings?.companyName || "Teknik Servis";
    const statusMsg = buildArizaWhatsAppMessage({
      customerName: ticket.customerName,
      ticketId: shortId,
      deviceType: ticket.deviceType,
      status: ticket.status,
      cost: ticket.totalCost,
      notes: ticket.resolutionNotes,
      companyName,
      mode: ticket.status === ServiceTicketStatus.COMPLETED ? "teslim" : "durum",
    });
    const presets = [
      {
        label: "Durum Bildirimi",
        body: buildArizaWhatsAppMessage({
          customerName: ticket.customerName,
          ticketId: shortId,
          deviceType: ticket.deviceType,
          status: ticket.status,
          cost: ticket.totalCost,
          notes: ticket.resolutionNotes,
          companyName,
          mode: "durum",
        }),
      },
      {
        label: "Teslimata Hazır",
        body: buildArizaWhatsAppMessage({
          customerName: ticket.customerName,
          ticketId: shortId,
          deviceType: ticket.deviceType,
          status: ticket.status,
          cost: ticket.totalCost,
          notes: ticket.resolutionNotes,
          companyName,
          mode: "teslim",
        }),
      },
      {
        label: "Bakım Hatırlatma",
        body: buildArizaWhatsAppMessage({
          customerName: ticket.customerName,
          ticketId: shortId,
          deviceType: ticket.deviceType,
          status: ticket.status,
          cost: ticket.totalCost,
          companyName,
          mode: "bakim",
        }),
      },
    ];
    setWaTicketModal({
      recipientName: ticket.customerName,
      phone: customer?.phone || "",
      entityId: ticket.id,
      message: statusMsg,
      presets,
    });
  };

  // Detail / Edits
  const [selectedProductToAdd, setSelectedProductToAdd] = useState("");
  const [quantityToAdd, setQuantityToAdd] = useState(1);
  const [isPaid, setIsPaid] = useState(true);
  const [maintenancePeriod, setMaintenancePeriod] = useState<number | "">("");
  const [hasUnsavedDetailChanges, setHasUnsavedDetailChanges] = useState(false);
  const [detailSavedAt, setDetailSavedAt] = useState<string | null>(null);

  const { isListening, supported, listen, stop } = useSpeechRecognition();

  const [activeSpeechField, setActiveSpeechField] = useState<string | null>(null);

  const startListening = (field: string, updateFn: (text: string) => void) => {
    if (isListening && activeSpeechField === field) {
      stop();
      setActiveSpeechField(null);
    } else {
      if (isListening) stop();
      setActiveSpeechField(field);
      listen((text) => {
        updateFn(text);
      });
    }
  };

  useEffect(() => {
    // Automatically schedule and send follow-up maintenance notifications
    const dueMaintenance = serviceTickets.filter((ticket) => {
      if (
        ticket.status === "Tamamlandı" &&
        ticket.nextMaintenanceDate &&
        !ticket.maintenanceReminderSent
      ) {
        const nextDate = new Date(ticket.nextMaintenanceDate).getTime();
        const now = Date.now();
        return nextDate <= now; // if due or past due
      }
      return false;
    });

    if (dueMaintenance.length > 0) {
      let updatedTickets = [...serviceTickets];
      let hasUpdates = false;

      const templateRaw =
        store.settings.email_template_maintenance ||
        defaultTemplates.maintenance_reminder;

      Promise.all(
        dueMaintenance.map(async (ticket) => {
          const customer = customers.find(
            (c) => String(c.id) === String(ticket.customerId),
          );
          if (!customer || !customer.email) return;

          const body = parseEmailTemplate(templateRaw, {
            MUSTERI_ADI: customer.companyName || customer.name || "",
            CIHAZ: ticket.deviceType,
            FIRMA_ADI: store.settings.companyName || "",
            FIRMA_TELEFON: store.settings.phone || "",
            FIRMA_MAIL: store.settings.email || "",
            FIRMA_ADRES: store.settings.address || "",
            FIRMA_VERGI_DAIRESI: store.settings.taxOffice || "",
            FIRMA_VKN: store.settings.taxNumber || "",
            TARIH: new Date(
              ticket.dateCompleted || ticket.dateCreated,
            ).toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
          });

          try {
            const res = await fetch("/api/send-email", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                to: customer.email,
                subject: `Periyodik Bakım Hatırlatması - ${ticket.deviceType}`,
                html: body,
              }),
            });

            if (res.ok) {
              const idx = updatedTickets.findIndex((t) => t.id === ticket.id);
              if (idx > -1) {
                updatedTickets[idx] = {
                  ...updatedTickets[idx],
                  maintenanceReminderSent: true,
                };
                hasUpdates = true;
              }
            }
          } catch (err) {
            console.error(err);
          }
        }),
      ).then(() => {
        if (hasUpdates) {
          store.setServiceTickets(updatedTickets);
          toast.success(
            `${dueMaintenance.length} adet otomatik bakım hatırlatma e-postası gönderildi`,
          );
        }
      });
    }
  }, [serviceTickets, customers, store]);

  const [maintenanceMonthStr, setMaintenanceMonthStr] = useState<string>(""); // e.g., '2023-10'

  const filteredTickets = serviceTickets
    .filter((ticket) => {
      const searchMatch =
        ticket.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        ticket.deviceType.toLowerCase().includes(searchTerm.toLowerCase()) ||
        ticket.serialNumber?.toLowerCase().includes(searchTerm.toLowerCase());

      if (!searchMatch) return false;

      if (activeTab === "maintenance") {
        if (!ticket.maintenancePeriodMonths) return false;
        if (maintenanceMonthStr && ticket.nextMaintenanceDate) {
          const d = new Date(ticket.nextMaintenanceDate);
          const mStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
          if (mStr !== maintenanceMonthStr) return false;
        }
        return true;
      }

      return true;
    })
    .sort((a, b) => {
      if (activeTab === "maintenance") {
        if (!a.nextMaintenanceDate) return 1;
        if (!b.nextMaintenanceDate) return -1;
        return (
          new Date(a.nextMaintenanceDate).getTime() -
          new Date(b.nextMaintenanceDate).getTime()
        );
      }
      return (
        new Date(b.dateCreated).getTime() - new Date(a.dateCreated).getTime()
      );
    });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  const totalPages = itemsPerPage === -1 ? 1 : Math.ceil(filteredTickets.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedTickets = itemsPerPage === -1 ? filteredTickets : filteredTickets.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, activeTab, maintenanceMonthStr]);

  const toggleTicketSelection = (id: string) => {
    const newSelection = new Set(selectedTicketIds);
    if (newSelection.has(id)) {
      newSelection.delete(id);
    } else {
      newSelection.add(id);
    }
    setSelectedTicketIds(newSelection);
  };

  const toggleAllSelection = () => {
    if (
      selectedTicketIds.size === filteredTickets.length &&
      filteredTickets.length > 0
    ) {
      setSelectedTicketIds(new Set());
    } else {
      setSelectedTicketIds(new Set(filteredTickets.map((t) => t.id)));
    }
  };

  const handleSaveTicket = () => {
    if (
      !formData.customerId ||
      !formData.deviceType ||
      !formData.issueDescription
    )
      return;

    const customer = customers.find(
      (c) => String(c.id) === String(formData.customerId),
    );
    if (customer && !isCustomerActive(customer)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      return;
    }
    const assignedPersonnel = personnel.find(
      (p) => String(p.id) === String(formData.personnelId),
    );

    if (formData.id) {
      const updatedTickets = serviceTickets.map((t) => {
        if (t.id === formData.id) {
          let nextMaintenanceDate = t.nextMaintenanceDate;
          if (
            formData.maintenancePeriodMonths &&
            formData.maintenancePeriodMonths > 0
          ) {
            const d = t.dateCompleted
              ? new Date(t.dateCompleted)
              : new Date(t.dateCreated);
            d.setMonth(d.getMonth() + formData.maintenancePeriodMonths);
            nextMaintenanceDate = d.toISOString();
          } else {
            nextMaintenanceDate = undefined;
          }

          return {
            ...t,
            customerId: customer!.id,
            customerName: customer!.name,
            personnelId: formData.personnelId || "",
            personnelName: assignedPersonnel
              ? `${assignedPersonnel.firstName} ${assignedPersonnel.lastName}`
              : "",
            deviceType: formData.deviceType || "",
            deviceInfo: formData.deviceInfo || "",
            serialNumber: formData.serialNumber,
            issueDescription: formData.issueDescription || "",
            priority: formData.priority || t.priority || "Normal",
            maintenancePeriodMonths: formData.maintenancePeriodMonths,
            nextMaintenanceDate,
          };
        }
        return t;
      });
      store.setServiceTickets(updatedTickets);
      toast.success("Kayıt başarıyla güncellendi.");
    } else {
      const dateCreated = new Date();
      let nextMaintenanceDate: string | undefined = undefined;
      if (
        formData.maintenancePeriodMonths &&
        formData.maintenancePeriodMonths > 0
      ) {
        const d = new Date(dateCreated);
        d.setMonth(d.getMonth() + formData.maintenancePeriodMonths);
        nextMaintenanceDate = d.toISOString();
      }

      const ticketId = `${store.settings.prefix_service || 'SRV'}-${store.settings.next_service_id || 1001}-${Math.random().toString(36).substr(2, 3).toUpperCase()}`;
      
      const newTicket: ServiceTicket = {
        id: ticketId,
        customerId: customer!.id,
        customerName: customer!.name,
        personnelId: formData.personnelId,
        personnelName: assignedPersonnel
          ? `${assignedPersonnel.firstName} ${assignedPersonnel.lastName}`
          : "",
        deviceType: formData.deviceType,
        deviceInfo: formData.deviceInfo || "",
        serialNumber: formData.serialNumber,
        issueDescription: formData.issueDescription,
        priority: formData.priority || "Normal",
        maintenancePeriodMonths: formData.maintenancePeriodMonths,
        nextMaintenanceDate,
        status: ServiceTicketStatus.PENDING,
        dateCreated: dateCreated.toISOString(),
        materialsUsed: [],
        laborFee: 0,
        taxRate: 20,
        totalCost: 0,
        plumbingChecklist: (store.settings.plumbingChecklistTemplate || []).map(
          (item) => ({
            itemName: item,
            isChecked: false,
          }),
        ),
      };
      
      store.setSettings({
        ...store.settings,
        next_service_id: (store.settings.next_service_id || 1001) + 1
      });
      
      store.setServiceTickets([...serviceTickets, newTicket]);
      toast.success("Yeni kayıt oluşturuldu.");
    }
    setIsModalOpen(false);
  };

  const getStatusColor = (status: ServiceTicketStatus) => {
    switch (status) {
      case ServiceTicketStatus.PENDING:
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case ServiceTicketStatus.IN_PROGRESS:
        return "bg-blue-100 text-blue-800 border-blue-200";
      case ServiceTicketStatus.COMPLETED:
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case ServiceTicketStatus.CANCELLED:
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 py-1 px-3 border border-gray-200";
    }
  };

  const openDetail = (ticket: ServiceTicket) => {
    setSelectedTicket({
      ...ticket,
      materialsUsed: (ticket.materialsUsed || []).map((m) => ({ ...m })),
      plumbingChecklist: ticket.plumbingChecklist
        ? ticket.plumbingChecklist.map((item) => ({ ...item }))
        : undefined,
    });
    setIsDetailModalOpen(true);
    setMaintenancePeriod(ticket.maintenancePeriodMonths || "");
    setHasUnsavedDetailChanges(false);
    setDetailSavedAt(null);
  };

  const closeDetailModal = async () => {
    if (
      hasUnsavedDetailChanges &&
      selectedTicket &&
      selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
      selectedTicket.status !== ServiceTicketStatus.CANCELLED
    ) {
      const ok = await confirmAction(
        "Arıza formunda kaydedilmemiş değişiklikler var. Kaydetmeden kapatmak istediğinize emin misiniz?",
        { title: "Kaydedilmemiş Değişiklikler", variant: "amber" },
      );
      if (!ok) return;
    }
    setHasUnsavedDetailChanges(false);
    setDetailSavedAt(null);
    setIsDetailModalOpen(false);
  };

  const saveTicketForm = (options?: { silent?: boolean }): ServiceTicket | null => {
    if (!selectedTicket) return null;
    if (
      selectedTicket.status === ServiceTicketStatus.COMPLETED ||
      selectedTicket.status === ServiceTicketStatus.CANCELLED
    ) {
      return selectedTicket;
    }

    const materialsTotal = (selectedTicket.materialsUsed || []).reduce(
      (acc, m) => acc + (Number(m.quantity) || 0) * (Number(m.unitPrice) || 0),
      0,
    );
    const laborFee = Number(selectedTicket.laborFee) || 0;
    const taxRate = Number(selectedTicket.taxRate ?? 20);
    const subtotal = materialsTotal + laborFee;
    const recalculatedTotal = subtotal + subtotal * (taxRate / 100);

    const parsedMaintenance = Number(maintenancePeriod) || 0;
    let nextMaintenanceDate = selectedTicket.nextMaintenanceDate;
    if (parsedMaintenance > 0) {
      const baseDate = selectedTicket.dateCreated
        ? new Date(selectedTicket.dateCreated)
        : new Date();
      if (!Number.isNaN(baseDate.getTime())) {
        baseDate.setMonth(baseDate.getMonth() + parsedMaintenance);
        nextMaintenanceDate = baseDate.toISOString();
      }
    } else {
      nextMaintenanceDate = undefined;
    }

    const nextStatus =
      selectedTicket.status === ServiceTicketStatus.PENDING
        ? ServiceTicketStatus.IN_PROGRESS
        : selectedTicket.status;

    const savedTicket: ServiceTicket = {
      ...selectedTicket,
      status: nextStatus,
      laborFee,
      taxRate,
      totalCost: recalculatedTotal,
      maintenancePeriodMonths: parsedMaintenance > 0 ? parsedMaintenance : undefined,
      nextMaintenanceDate,
    };

    store.setServiceTickets(
      serviceTickets.map((t) => (t.id === savedTicket.id ? savedTicket : t)),
    );
    setSelectedTicket(savedTicket);
    setHasUnsavedDetailChanges(false);
    setDetailSavedAt(
      new Date().toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    );

    if (!options?.silent) {
      toast.success(
        "Arıza formu kaydedildi. Onarım bittiğinde 'Formu Tamamla' ile işlemi sonlandırabilirsiniz.",
      );
    }
    return savedTicket;
  };

  const openEditTicket = (ticket: ServiceTicket) => {
    setFormData({
      id: ticket.id,
      customerId: ticket.customerId,
      deviceType: ticket.deviceType,
      deviceInfo: ticket.deviceInfo || "",
      serialNumber: ticket.serialNumber || "",
      issueDescription: ticket.issueDescription,
      priority: ticket.priority || "Normal",
      personnelId: ticket.personnelId || "",
      maintenancePeriodMonths: ticket.maintenancePeriodMonths,
    });
    setIsModalOpen(true);
  };

  const handleDeleteTicket = (ticketId: string) => {
    store.setServiceTickets(serviceTickets.filter((t) => t.id !== ticketId));
    toast.success("Kayıt başarıyla silindi.");
  };

  const addMaterialToTicket = () => {
    if (!selectedTicket || !selectedProductToAdd || quantityToAdd <= 0) return;
    const isZimmet = selectedProductToAdd.startsWith('zimmet_');
    const id = selectedProductToAdd.replace('zimmet_', '').replace('depo_', '');
    let material: ServiceMaterial;

    if (isZimmet) {
       const techPerson = store.personnel.find(p => p.id === selectedTicket.personnelId);
       if (!techPerson) return;
       const fixture = techPerson.fixtures?.find(f => String(f.id) === id);
       if (!fixture) return;
       if (fixture.quantity < quantityToAdd) {
           toast.error('Zimmetinizde bu üründen yeterli miktarda yok.');
           return;
       }
       const baseProduct = products.find(p => p.id === fixture.productId);
       if (baseProduct && !isProductActive(baseProduct)) {
           toast.error(PASSIVE_PRODUCT_MESSAGE);
           return;
       }
       
       material = {
         productId: fixture.productId,
         productName: fixture.productName,
         quantity: quantityToAdd,
         unit: baseProduct?.unit || 'Adet',
         unitPrice: baseProduct?.price || 0,
         source: 'Zimmet',
         fixtureId: fixture.id
       };
    } else {
       const product = products.find(
         (p) => String(p.id) === String(id),
       );
       if (!product) return;
       if (!isProductActive(product)) {
         toast.error(PASSIVE_PRODUCT_MESSAGE);
         return;
       }

       material = {
         productId: product.id,
         productName: product.name,
         quantity: quantityToAdd,
         unit: product.unit || 'Adet',
         unitPrice: product.price,
         source: 'Depo'
       };
    }

    const updatedTicket = {
      ...selectedTicket,
      materialsUsed: [...selectedTicket.materialsUsed, material],
    };

    // Recalculate total
    const materialsTotal = updatedTicket.materialsUsed.reduce(
      (acc, m) => acc + m.quantity * m.unitPrice,
      0,
    );
    const subtotal = materialsTotal + (updatedTicket.laborFee || 0);
    updatedTicket.totalCost =
      subtotal + subtotal * ((updatedTicket.taxRate ?? 20) / 100);

    setSelectedTicket(updatedTicket);
    setHasUnsavedDetailChanges(true);
    setSelectedProductToAdd("");
    setQuantityToAdd(1);
  };

  const removeMaterial = (index: number) => {
    if (!selectedTicket) return;
    const newMaterials = [...selectedTicket.materialsUsed];
    newMaterials.splice(index, 1);

    const updatedTicket = {
      ...selectedTicket,
      materialsUsed: newMaterials,
    };

    const materialsTotal = updatedTicket.materialsUsed.reduce(
      (acc, m) => acc + m.quantity * m.unitPrice,
      0,
    );
    const subtotal = materialsTotal + (updatedTicket.laborFee || 0);
    updatedTicket.totalCost =
      subtotal + subtotal * ((updatedTicket.taxRate ?? 20) / 100);

    setSelectedTicket(updatedTicket);
    setHasUnsavedDetailChanges(true);
  };

  const toggleChecklistItem = (index: number) => {
    if (!selectedTicket || !selectedTicket.plumbingChecklist) return;
    const newList = selectedTicket.plumbingChecklist.map((item, idx) =>
      idx === index ? { ...item, isChecked: !item.isChecked } : item,
    );
    const updatedTicket = { ...selectedTicket, plumbingChecklist: newList };
    setSelectedTicket(updatedTicket);
    setHasUnsavedDetailChanges(true);
  };

  const completeTicket = () => {
    if (!selectedTicket) return;
    if (hasUnsavedDetailChanges) {
      toast.error("Lütfen tamamlamadan önce 'Formu Kaydet' butonu ile formu kaydedin.");
      return;
    }

    // Check stock for materials and reduce them
    const newProducts = [...products];
    const newPersonnelList = [...store.personnel];
    let personnelUpdated = false;
    const materialsToProcess = selectedTicket.materialsUsed || [];

    for (const material of materialsToProcess) {
      if (material.source === 'Zimmet') {
        const pIndex = newPersonnelList.findIndex(p => String(p.id) === String(selectedTicket.personnelId));
        if (pIndex > -1 && newPersonnelList[pIndex].fixtures) {
           const fIndex = newPersonnelList[pIndex].fixtures!.findIndex(f => String(f.id) === String(material.fixtureId));
           if (fIndex > -1) {
              const updatedFixtures = [...newPersonnelList[pIndex].fixtures!];
              updatedFixtures[fIndex] = {
                 ...updatedFixtures[fIndex],
                 quantity: Math.max(0, updatedFixtures[fIndex].quantity - material.quantity)
              };
              newPersonnelList[pIndex] = { ...newPersonnelList[pIndex], fixtures: updatedFixtures };
              personnelUpdated = true;
           }
        }
      } else {
        const pIndex = newProducts.findIndex((p) => String(p.id) === String(material.productId));
        if (pIndex > -1) {
          let p = newProducts[pIndex];
          let remainingQuantity = material.quantity;
          let newWarehouseStocks = [...(p.warehouseStocks || [])];
  
          for (let i = 0; i < newWarehouseStocks.length; i++) {
            if (remainingQuantity <= 0) break;
            if (newWarehouseStocks[i].stock > 0) {
              const deduct = Math.min(
                newWarehouseStocks[i].stock,
                remainingQuantity,
              );
              newWarehouseStocks[i] = {
                ...newWarehouseStocks[i],
                stock: newWarehouseStocks[i].stock - deduct,
              };
              remainingQuantity -= deduct;
            }
          }
  
          newProducts[pIndex] = {
            ...p,
            stock: Math.max(0, p.stock - material.quantity),
            warehouseStocks: newWarehouseStocks,
          };
        }
      }
    }
    
    store.setProducts(newProducts);
    if (personnelUpdated) {
       store.setPersonnel(newPersonnelList);
    }

    // Apply financial changes (avoid double-charging if already converted to an Order)
    const linkedOrder = findConvertedOrder(selectedTicket);
    const alreadyConvertedToOrder = Boolean(selectedTicket.isConvertedToOrder || linkedOrder);

    if (selectedTicket.totalCost > 0) {
      if (!alreadyConvertedToOrder) {
        if (isPaid) {
          const cashTrx: CashTransaction = {
            id: Math.random().toString(36).substr(2, 9),
            date: new Date().toISOString(),
            type: "Gelir",
            category: "Satış",
            amount: selectedTicket.totalCost,
            description: `Servis Formu: ${selectedTicket.deviceType} onarımı peşin tahsilat`,
            customerId: selectedTicket.customerId,
          };
          store.setCashTransactions((prev: any) => [...(prev || []), cashTrx]);
        } else {
          const customerTrx: CustomerTransaction = {
            id: Math.random().toString(36).substr(2, 9),
            customerId: selectedTicket.customerId,
            date: new Date().toISOString(),
            type: "Satış",
            amount: selectedTicket.totalCost,
            description: `Servis Formu: ${selectedTicket.deviceType} onarımı`,
          };
          store.setTransactions((prev: any) => [...(prev || []), customerTrx]);

          // Update customer balance (Buyer goes positive balance normally or we subtract)
          store.setCustomers((prev: any) =>
            (prev || []).map((c: any) =>
              String(c.id) === String(selectedTicket.customerId)
                ? { ...c, balance: (Number(c.balance) || 0) + selectedTicket.totalCost }
                : c
            )
          );
        }
      } else if (isPaid) {
        // Order debit was already posted during conversion; record cash collection & offset customer receivable
        const cashTrx: CashTransaction = {
          id: Math.random().toString(36).substr(2, 9),
          date: new Date().toISOString(),
          type: "Gelir",
          category: "Cari Tahsilat",
          amount: selectedTicket.totalCost,
          description: `Servis / Sipariş Tahsilatı: ${selectedTicket.deviceType} (${linkedOrder?.id || selectedTicket.convertedOrderId || selectedTicket.id})`,
          customerId: selectedTicket.customerId,
          orderId: linkedOrder?.id || selectedTicket.convertedOrderId || undefined,
        };
        store.setCashTransactions((prev: any) => [...(prev || []), cashTrx]);

        const paymentTrx: CustomerTransaction = {
          id: Math.random().toString(36).substr(2, 9),
          customerId: selectedTicket.customerId,
          orderId: linkedOrder?.id || selectedTicket.convertedOrderId || undefined,
          date: new Date().toISOString(),
          type: "Tahsilat",
          amount: selectedTicket.totalCost,
          description: `Servis / Sipariş Peşin Tahsilatı: ${linkedOrder?.id || selectedTicket.convertedOrderId || selectedTicket.id}`,
        };
        store.setTransactions((prev: any) => [...(prev || []), paymentTrx]);

        store.setCustomers((prev: any) =>
          (prev || []).map((c: any) =>
            String(c.id) === String(selectedTicket.customerId)
              ? { ...c, balance: (Number(c.balance) || 0) - selectedTicket.totalCost }
              : c
          )
        );
      }
    }

    if (linkedOrder && linkedOrder.status !== OrderStatus.COMPLETED && linkedOrder.status !== OrderStatus.CANCELLED) {
      store.setOrders((prev: Order[]) =>
        (prev || []).map((o) =>
          o.id === linkedOrder.id ? { ...o, status: OrderStatus.COMPLETED } : o
        )
      );
    }

    let nextMaintenanceDate: string | undefined = undefined;
    if (maintenancePeriod && maintenancePeriod > 0) {
      const d = new Date();
      d.setMonth(d.getMonth() + maintenancePeriod);
      nextMaintenanceDate = d.toISOString();
    }

    const updatedTicket = {
      ...selectedTicket,
      status: ServiceTicketStatus.COMPLETED,
      dateCompleted: new Date().toISOString(),
      maintenancePeriodMonths: maintenancePeriod || undefined,
      nextMaintenanceDate,
    };

    store.setServiceTickets(
      serviceTickets.map((t) =>
        t.id === selectedTicket.id ? updatedTicket : t,
      ),
    );
    setSelectedTicket(updatedTicket);
    setHasUnsavedDetailChanges(false);
    setDetailSavedAt(null);
    toast.success("Arıza formu tamamlandı ve işlem sonlandırıldı.");
  };

  const round2 = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

  const findConvertedOrder = (ticket: ServiceTicket): Order | undefined => {
    const ordersList = store.orders || [];
    if (ticket.convertedOrderId) {
      const byId = ordersList.find((o) => String(o.id) === String(ticket.convertedOrderId));
      if (byId) return byId;
    }
    return ordersList.find((o) => String(o.serviceTicketId || "") === String(ticket.id));
  };

  const buildTicketOrderItems = (ticket: ServiceTicket): OrderItem[] => {
    const ticketTaxRate =
      ticket.taxRate !== undefined && ticket.taxRate !== null && Number.isFinite(Number(ticket.taxRate))
        ? Number(ticket.taxRate)
        : 20;

    const items: OrderItem[] = [];

    for (const m of ticket.materialsUsed || []) {
      const matchedProduct = products.find((p) => String(p.id) === String(m.productId));
      const resolvedName =
        String(m.productName || "").trim() ||
        String(matchedProduct?.name || "").trim() ||
        `${ticket.deviceType || "Teknik Servis"} Yedek Parça`;
      const resolvedQty = Number(m.quantity) > 0 ? Number(m.quantity) : 1;
      const resolvedPrice = Number.isFinite(Number(m.unitPrice)) ? Number(m.unitPrice) : Number(matchedProduct?.price || 0);
      const resolvedUnit = String(m.unit || matchedProduct?.unit || "Adet").trim() || "Adet";

      items.push({
        productId: String(m.productId || `MAT-${ticket.id}-${items.length + 1}`),
        productName: resolvedName,
        quantity: resolvedQty,
        unit: resolvedUnit,
        price: round2(resolvedPrice),
        taxRate: ticketTaxRate,
      });
    }

    const laborFee = Number(ticket.laborFee) || 0;
    if (laborFee > 0) {
      const devicePrefix = String(ticket.deviceType || "").trim();
      items.push({
        productId: `LABOR-${ticket.id}`,
        productName: devicePrefix ? `${devicePrefix} - Servis / İşçilik Hizmeti` : "Teknik Servis / İşçilik Hizmeti",
        quantity: 1,
        unit: "Hizmet",
        price: round2(laborFee),
        taxRate: ticketTaxRate,
      });
    }

    // Fallback when neither materials nor laborFee were entered, but ticket has a totalCost
    if (items.length === 0 && Number(ticket.totalCost) > 0) {
      const netAmount = round2(Number(ticket.totalCost) / (1 + ticketTaxRate / 100));
      const deviceLabel = String(ticket.deviceType || "Teknik Servis").trim();
      const issueSnippet = String(ticket.issueDescription || "").trim().replace(/\s+/g, " ").slice(0, 60);
      items.push({
        productId: `SERVICE-${ticket.id}`,
        productName: issueSnippet ? `${deviceLabel} - ${issueSnippet}` : `${deviceLabel} - Bakım / Onarım Hizmeti`,
        quantity: 1,
        unit: "Hizmet",
        price: netAmount,
        taxRate: ticketTaxRate,
      });
    }

    return items;
  };

  const convertTicketToOrder = (ticket: ServiceTicket) => {
    if (!ticket) return;

    if (ticket.status === ServiceTicketStatus.CANCELLED) {
      toast.error("İptal edilen arıza formu siparişe çevrilemez.");
      return;
    }

    const existingOrder = findConvertedOrder(ticket);
    if (existingOrder || ticket.isConvertedToOrder) {
      toast.error(
        `Bu arıza formu zaten siparişe çevrilmiş${existingOrder?.id ? ` (${existingOrder.id})` : ticket.convertedOrderId ? ` (${ticket.convertedOrderId})` : ""}.`
      );
      return;
    }

    const customer = customers.find((c) => String(c.id) === String(ticket.customerId));
    if (customer && !isCustomerActive(customer)) {
      toast.error(`Pasif cari hesap (${customer.companyName || customer.name}) için arıza formu siparişe çevrilemez.`);
      return;
    }

    const materialProductIds = (ticket.materialsUsed || []).map((m) => m.productId).filter(Boolean);
    const passiveItems = findPassiveProducts(materialProductIds, products);
    if (passiveItems.length > 0) {
      toast.error(
        `Arıza formunda pasif ürün bulunuyor (${passiveItems.map((p) => p.name).join(", ")}). Önce aktif hale getirin.`
      );
      return;
    }

    const orderItems = buildTicketOrderItems(ticket);
    if (orderItems.length === 0) {
      toast.error("Siparişe çevirmek için en az bir kullanılan malzeme veya işçilik ücreti giriniz.");
      return;
    }

    const subTotal = round2(orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0));
    const taxTotal = round2(
      orderItems.reduce((sum, item) => sum + item.price * item.quantity * ((item.taxRate ?? 20) / 100), 0)
    );
    const total = round2(subTotal + taxTotal);

    const orderPrefix = String(store.settings.prefix_order || "SIP").trim().toUpperCase() || "SIP";
    const nextOrderSeq = Number(store.settings.next_order_id || 1001);
    const randomPart = Math.random().toString(36).substring(2, 5).toUpperCase();
    const newOrderId = `${orderPrefix}-${nextOrderSeq}-SRV-${randomPart}`;

    const noteParts = [
      `Arıza Formu No: ${ticket.id}`,
      ticket.deviceType ? `Cihaz: ${ticket.deviceType}${ticket.serialNumber ? ` (Seri No: ${ticket.serialNumber})` : ""}` : "",
      ticket.issueDescription ? `Arıza: ${ticket.issueDescription}` : "",
      ticket.resolutionNotes ? `Yapılan İşlemler: ${ticket.resolutionNotes}` : "",
    ].filter(Boolean);

    const newOrder: Order = {
      id: newOrderId,
      customerId: ticket.customerId,
      customerName: customer?.companyName || customer?.name || ticket.customerName,
      date: new Date().toISOString(),
      subTotal,
      taxTotal,
      total,
      currency: "TRY",
      exchangeRate: 1,
      status: ticket.status === ServiceTicketStatus.COMPLETED ? OrderStatus.COMPLETED : OrderStatus.PENDING,
      serviceTicketId: ticket.id,
      items: orderItems,
      notes: noteParts.join("\n"),
    };

    store.setOrders((prev: Order[]) => [newOrder, ...(prev || [])]);
    store.setSettings({
      ...store.settings,
      next_order_id: nextOrderSeq + 1,
    });

    // If ticket isn't completed yet, post customer receivable now (completed tickets already posted it in completeTicket)
    if (ticket.status !== ServiceTicketStatus.COMPLETED && total > 0 && ticket.customerId) {
      const customerTrx: CustomerTransaction = {
        id: Math.random().toString(36).substr(2, 9),
        customerId: ticket.customerId,
        orderId: newOrder.id,
        date: new Date().toISOString().split("T")[0],
        type: "Satış",
        amount: total,
        description: `Arıza Formundan Siparişe: ${newOrder.id} (${ticket.deviceType})`,
      };
      store.setTransactions((prev: any) => [...(prev || []), customerTrx]);
      store.setCustomers((prev: any) =>
        (prev || []).map((c: any) =>
          String(c.id) === String(ticket.customerId)
            ? { ...c, balance: round2((Number(c.balance) || 0) + total) }
            : c
        )
      );
    }

    const updatedTicket: ServiceTicket = {
      ...ticket,
      isConvertedToOrder: true,
      convertedOrderId: newOrder.id,
    };

    store.setServiceTickets(
      serviceTickets.map((t) => (t.id === ticket.id ? updatedTicket : t))
    );
    if (selectedTicket?.id === ticket.id) {
      setSelectedTicket(updatedTicket);
    }

    toast.success(`Arıza formu ${newOrder.id} no'lu siparişe dönüştürüldü (${orderItems.length} kalem).`);
  };

  const convertTicketToInvoiceDraft = (ticket: ServiceTicket) => {
    if (!ticket) return;
    const orderItems = buildTicketOrderItems(ticket);
    if (orderItems.length === 0) {
      toast.error("Faturaya çevirmek için en az bir malzeme veya işçilik ücreti giriniz.");
      return;
    }

    const linkedOrder = findConvertedOrder(ticket);
    const targetOrderId = linkedOrder?.id || ticket.convertedOrderId || ticket.id;
    const existingInvoice = (store.eInvoices || []).find(
      (inv: any) => String(inv.orderId || "") === String(targetOrderId) && inv.status !== "Reddedildi"
    );
    if (existingInvoice) {
      toast.error(`Bu kayıt için zaten fatura oluşturulmuş (${existingInvoice.id}).`);
      return;
    }

    const customer = customers.find((c) => String(c.id) === String(ticket.customerId));
    const subTotal = round2(orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0));
    const taxTotal = round2(
      orderItems.reduce((sum, item) => sum + item.price * item.quantity * ((item.taxRate ?? 20) / 100), 0)
    );
    const total = round2(subTotal + taxTotal);
    const isZeroTax = taxTotal === 0 || orderItems.every((i) => Number(i.taxRate ?? 20) === 0);

    const invoiceItems = orderItems.map((item) => {
      const rate = Number(item.taxRate ?? 20);
      const matchedProduct = products.find((p) => String(p.id) === String(item.productId));
      return {
        productId: item.productId,
        productName: item.productName,
        name: item.productName,
        code: matchedProduct?.code || matchedProduct?.barcode || "",
        quantity: item.quantity,
        unit: item.unit || "Adet",
        netPrice: round2(item.price),
        price: round2(item.price * (1 + rate / 100)),
        taxRate: rate,
        discount: 0,
      };
    });

    const invoiceData = {
      id: `TAS-${Date.now().toString(36).toUpperCase()}`,
      orderId: targetOrderId,
      customerName: customer?.companyName || customer?.name || ticket.customerName,
      amount: total,
      subTotal,
      taxTotal,
      total,
      currency: "TRY",
      exchangeRate: 1,
      type: "E-Arşiv Fatura",
      invoiceType: isZeroTax ? "ISTISNA" : "SATIS",
      exceptionCode: isZeroTax ? "351" : "",
      exceptionReason: isZeroTax ? "KDV - İstisna Olmayan Diğer" : "",
      scenario: "EARSIVFATURA",
      date: new Date().toISOString(),
      note: `Arıza / Servis Formu: ${ticket.id} - ${ticket.deviceType}`,
      notes: `Arıza / Servis Formu: ${ticket.id} - ${ticket.deviceType}`,
      items: invoiceItems,
      status: "Taslak",
    };

    if (store.setEInvoices) {
      store.setEInvoices([...(store.eInvoices || []), invoiceData]);
      toast.success(`Arıza formu ${invoiceItems.length} kalem ile E-Fatura taslağına dönüştürüldü.`);
    }
  };

  const generateHTML = (format: "a4" | "thermal" | "barcode", ticketToPrint?: ServiceTicket) => {
    const tkt = ticketToPrint || selectedTicket;
    if (!tkt) return "";
    const isA4 = format === "a4";

    const isBarcode = format === "barcode";
    const qrUrl = encodeURIComponent(
      `${window.location.origin}?public_form=${tkt.id}&type=ticket&t=${localStorage.getItem('esila_tenant_id') || '1111111111'}`
    );

    if (isBarcode) {
      return `
        <!DOCTYPE html>
        <html>
          <head>
            <style>
              @page { size: 50mm 30mm; margin: 0; }
              body { 
                font-family: 'Inter', sans-serif; 
                margin: 0; 
                padding: 2mm; 
                width: 50mm; 
                height: 30mm; 
                box-sizing: border-box; 
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
              }
              .ticket-id { font-size: 10px; font-weight: bold; margin-bottom: 2px; }
              .qr-code { text-align: center; }
              .qr-code img { width: 18mm; height: 18mm; display: block; margin: 0 auto; }
              .customer-name { font-size: 8px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%; text-align: center; }
            </style>
          </head>
          <body>
            <div class="ticket-id">${tkt.id}</div>
            <div class="qr-code">
              <img src="https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${qrUrl}" alt="QR Kod" />
            </div>
            <div class="customer-name">${tkt.customerName}</div>
          </body>
        </html>
      `;
    }


    const taxRate = tkt.taxRate || 20;
    const materialsTotal = tkt.materialsUsed.reduce(
      (acc, m) => acc + m.quantity * m.unitPrice,
      0,
    );
    const subtotal = materialsTotal + (tkt.laborFee || 0);
    const vatAmount = subtotal * (taxRate / 100);

    const materialsHtml = tkt.materialsUsed
      .map(
        (m) => `
      <tr>
        <td style="padding: 4px 0">${m.productName}</td>
        <td style="padding: 4px 0; text-align: center;">${m.quantity} ${m.unit || 'Adet'}</td>
        ${isA4 ? `<td style="padding: 4px 0; text-align: right;">${m.unitPrice.toLocaleString("tr-TR")} ₺</td>` : ""}
        <td style="padding: 4px 0; text-align: right;">${(m.quantity * m.unitPrice).toLocaleString("tr-TR")} ₺</td>
      </tr>
    `,
      )
      .join("");

    const laborHtml =
      tkt.laborFee > 0
        ? `
      <tr>
        <td colspan="${isA4 ? "3" : "2"}" style="padding: 4px 0; border-top: 1px dashed #ccc; font-weight: bold;">İşçilik Ücreti</td>
        <td style="padding: 4px 0; text-align: right; border-top: 1px dashed #ccc; font-weight: bold;">${tkt.laborFee.toLocaleString("tr-TR")} ₺</td>
      </tr>
    `
        : "";

    const checklistHtml =
      tkt.plumbingChecklist &&
      tkt.plumbingChecklist.length > 0
        ? `
        <div class="desc-title">Bakım / Kontrol Listesi:</div>
        <div style="margin-top: 5px;">
          ${tkt.plumbingChecklist
            .map(
              (item) => `
            <div style="margin-bottom: 3px;">
              <span style="font-family: monospace; font-size: ${isA4 ? "14px" : "12px"};">${item.isChecked ? "[ X ]" : "[   ]"}</span> ${item.itemName}
            </div>
          `,
            )
            .join("")}
        </div>
    `
        : "";

    const resolutionHtml = tkt.resolutionNotes
      ? `
      <div class="desc">
        <div class="desc-title">Yapılan İşlemler / Çözüm Detayı:</div>
        <div class="desc-text">${tkt.resolutionNotes}</div>
      </div>
    `
      : "";

    const escHtml = (v: unknown) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const companyIban = resolvedCompanyBank.iban;
    const companyBankName = resolvedCompanyBank.bankName;
    const companyOwner = resolvedCompanyBank.companyName;
    const ibanHtml = companyIban
      ? `
      <div class="desc" style="margin-top: 12px; page-break-inside: avoid;">
        <div class="desc-title">Banka / Havale - EFT Bilgileri:</div>
        ${companyOwner ? `<div style="font-size: ${isA4 ? "11px" : "10px"}; color: #374151;"><strong>Hesap Sahibi:</strong> ${escHtml(companyOwner)}</div>` : ""}
        ${companyBankName ? `<div style="font-size: ${isA4 ? "11px" : "10px"}; color: #374151;"><strong>Banka:</strong> ${escHtml(companyBankName)}</div>` : ""}
        <div style="font-family: monospace; font-weight: bold; font-size: ${isA4 ? "12px" : "11px"}; color: #111827; margin-top: 2px;">IBAN: ${escHtml(companyIban)}</div>
      </div>
    `
      : "";

    const qrCodeHtml = `
      <div style="text-align: center; margin-top: 20px;">
        <img src="https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${qrUrl}" alt="QR Kod" style="width: 100px; height: 100px;" />
        <div style="font-size: 10px; margin-top: 5px; color: #6b7280;">Formu Görüntüle</div>
      </div>
    `;

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Servis Formu - ${tkt.id}</title>
          <style>
            @page { size: ${isA4 ? "A4 portrait" : "80mm auto"}; margin: ${isA4 ? "10mm" : "0"}; }
            body { 
              font-family: 'Inter', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
              margin: 0 auto; 
              padding: ${isA4 ? "0" : "4mm"}; 
              width: ${isA4 ? "190mm" : "72mm"};
              box-sizing: border-box;
              color: #111827;
              font-size: ${isA4 ? "12px" : "12px"};
              line-height: 1.4;
            }
            .header { text-align: center; margin-bottom: ${isA4 ? "20px" : "15px"}; border-bottom: ${isA4 ? `2px solid ${store.settings?.invoiceTemplate_color || '#10b981'}` : "1px solid #000"}; padding-bottom: ${isA4 ? "10px" : "10px"}; }
            .header img { max-height: 80px; object-fit: contain; margin-bottom: 10px; }
            .header h1 { margin: 0; padding: 0; font-size: ${isA4 ? "24px" : "18px"}; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: ${isA4 ? (store.settings?.invoiceTemplate_color || '#065f46') : "#000"}; }
            .header p { margin: 2px 0; font-size: 11px; font-weight: normal; color: #374151; }
            .header-info { font-size: ${isA4 ? "11px" : "10px"}; margin-top: 5px; color: #4b5563; }
            
            .info-grid { display: ${isA4 ? "grid" : "block"}; grid-template-columns: 1fr 1fr; gap: ${isA4 ? "15px" : "0"}; margin-bottom: ${isA4 ? "15px" : "15px"}; }
            .info-card { background: ${isA4 ? "#f9fafb" : "transparent"}; padding: ${isA4 ? "10px" : "0"}; border-radius: ${isA4 ? "8px" : "0"}; border: ${isA4 ? "1px solid #e5e7eb" : "none"}; margin-bottom: ${isA4 ? "0" : "10px"}; }
            
            .info-row { display: flex; justify-content: space-between; border-bottom: 1px dotted #ccc; padding: ${isA4 ? "4px 0" : "2px 0"}; }
            .info-row:last-child { border-bottom: none; }
            .info-row strong { text-align: left; color: #374151; font-size: 12px; }
            .info-row span { text-align: right; font-weight: 500; font-size: 12px; }
            
            .desc { margin-top: 10px; background: ${isA4 ? "#f9fafb" : "transparent"}; padding: ${isA4 ? "10px" : "10px 0"}; border-radius: ${isA4 ? "8px" : "0"}; border: ${isA4 ? "1px solid #e5e7eb" : "none"}; border-top: ${isA4 ? "1px solid #e5e7eb" : "1px dashed #ccc"}; }
            .desc-title { font-weight: bold; margin-bottom: 6px; text-transform: uppercase; font-size: ${isA4 ? "11px" : "11px"}; color: ${isA4 ? (store.settings?.invoiceTemplate_color || '#4b5563') : "#4b5563"}; letter-spacing: 0.5px; }
            .desc-text { white-space: pre-wrap; font-size: ${isA4 ? "12px" : "12px"}; color: #111827; }
            
            table { width: 100%; border-collapse: collapse; margin-top: 15px; margin-bottom: 15px; font-size: ${isA4 ? "12px" : "11px"}; }
            th { text-align: left; border-bottom: 2px solid #000; padding: ${isA4 ? "6px" : "4px"} 4px; font-weight: bold; color: #374151; }
            td { padding: ${isA4 ? "6px" : "4px"} 4px; border-bottom: 1px solid #e5e7eb; }
            
            .total-section { text-align: right; font-weight: bold; font-size: ${isA4 ? "16px" : "14px"}; padding-top: 10px; margin-top: 10px; border-top: 2px solid #000; color: #111827; }
            
            .signatures { display: ${isA4 ? "flex" : "block"}; justify-content: space-between; margin-top: ${isA4 ? "20px" : "20px"}; padding: ${isA4 ? "0 20px" : "0"}; font-size: ${isA4 ? "12px" : "12px"}; page-break-inside: avoid; align-items: flex-end; }
            .signature-box { text-align: center; color: #374151; margin-bottom: ${isA4 ? "0" : "20px"}; width: ${isA4 ? "30%" : "100%"}; }
            .signature-line { margin-top: ${isA4 ? "40px" : "40px"}; border-bottom: 1px solid #000; width: ${isA4 ? "100%" : "100%"}; margin-bottom: 6px; display: inline-block; }
            
            .footer { text-align: center; margin-top: ${isA4 ? "20px" : "20px"}; font-size: ${isA4 ? "10px" : "10px"}; color: #6b7280; border-top: 1px dashed #ccc; padding-top: 10px; page-break-inside: avoid; }
          </style>
        </head>
        <body>
          <div class="header">
            ${store.settings?.companyLogo ? `<img src="${store.settings.companyLogo}" alt="Logo" />` : ""}
            <h1>ARIZA / SERVİS FORMU</h1>
            ${store.settings?.companyName ? `<p>${store.settings.companyName}</p>` : ""}
            <div class="header-info">
              Kayıt No: ${(tkt.id.length > 20 ? tkt.id.split("-")[0].toUpperCase() : tkt.id)} &nbsp;|&nbsp; 
              Kayıt: ${new Date(tkt.dateCreated).toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })} &nbsp;|&nbsp; 
              Çıktı: ${new Date().toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
            </div>
          </div>
          
          <div class="info-grid">
            <div class="info-card">
              <div class="desc-title" style="margin-bottom: 10px; ${isA4 ? "" : "display:none;"}">Müşteri Bilgileri</div>
              <div class="info-row"><strong>Müşteri:</strong> <span>${tkt.customerName}</span></div>
              <div class="info-row"><strong>Personel:</strong> <span>${tkt.personnelName || "-"}</span></div>
              <div class="info-row"><strong>Durum:</strong> <span>${tkt.status}</span></div>
            </div>
            
            <div class="info-card">
              <div class="desc-title" style="margin-bottom: 10px; ${isA4 ? "" : "display:none;"}">Cihaz Bilgileri</div>
              <div class="info-row"><strong>Cihaz:</strong> <span>${tkt.deviceType}</span></div>
              ${tkt.serialNumber ? `<div class="info-row"><strong>Seri No:</strong> <span>${tkt.serialNumber}</span></div>` : ""}
              ${
                tkt.maintenancePeriodMonths
                  ? `
                 <div class="info-row"><strong>Pr. Bakım:</strong> <span>${tkt.maintenancePeriodMonths} Ay</span></div>
                 ${tkt.nextMaintenanceDate ? `<div class="info-row"><strong>Snr. Bakım:</strong> <span>${new Date(tkt.nextMaintenanceDate).toLocaleDateString("tr-TR")}</span></div>` : ""}
              `
                  : ""
              }
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: ${isA4 ? "15px" : "10px"};">
            <div class="desc" style="margin-top: 10px;">
              <div class="desc-title">Şikayet / Arıza Detayı:</div>
              <div class="desc-text">${tkt.issueDescription}</div>
            </div>
            ${checklistHtml ? `
            <div class="desc" style="margin-top: 10px;">
              ${checklistHtml}
            </div>
            ` : ""}
          </div>
          ${resolutionHtml}
          
          ${
            tkt.materialsUsed.length > 0 ||
            tkt.laborFee > 0
              ? `
          <table>
            <thead>
              <tr>
                <th>İşlem/Parça</th>
                <th style="text-align: center;">Ad.</th>
                ${isA4 ? `<th style="text-align: right;">Br.</th>` : ""}
                <th style="text-align: right;">Tutar</th>
              </tr>
            </thead>
            <tbody>
              ${materialsHtml}
              ${laborHtml}
            </tbody>
          </table>
          <div class="total-section">
            <div style="display: flex; justify-content: flex-end; gap: 15px; font-size: ${isA4 ? "14px" : "12px"}; font-weight: normal; margin-bottom: 5px;">
              <span style="color: #4b5563;">Ara Toplam:</span>
              <span>${subtotal.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</span>
            </div>
            <div style="display: flex; justify-content: flex-end; gap: 15px; font-size: ${isA4 ? "14px" : "12px"}; font-weight: normal; margin-bottom: 8px;">
              <span style="color: #4b5563;">KDV (%${taxRate}):</span>
              <span>${vatAmount.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</span>
            </div>
            <div style="display: flex; justify-content: flex-end; gap: 15px; margin-top: 5px; border-top: 1px dotted #ccc; padding-top: 8px;">
              <span style="color: #111827;">Genel Toplam:</span>
              <span style="color: #111827;">${tkt.totalCost.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}</span>
            </div>
          </div>
          `
              : ""
          }
          
          ${ibanHtml}
          <div class="signatures">
            <div class="signature-box">
              <strong>Müşteri</strong>
              <div class="signature-line"></div>
              <span>Ad Soyad / İmza</span>
            </div>
            ${isA4 ? qrCodeHtml : ""}
            <div class="signature-box">
              <strong>Firma Yetkilisi</strong>
              <div class="signature-line"></div>
              <span>Ad Soyad / İmza</span>
            </div>
          </div>
          
          ${!isA4 ? qrCodeHtml : ""}
          
          <div class="footer">
            Bu belge bilgilendirme amaçlıdır. Mali değeri yoktur. <br/>
            Bizi tercih ettiğiniz için teşekkür ederiz.
          </div>
        </body>
      </html>
    `;
  };

  const handlePrint = (format: "a4" | "thermal" | "barcode", ticketToPrint?: ServiceTicket) => {
    const tkt = ticketToPrint || selectedTicket;
    if (!tkt) return;
    const html = generateHTML(format, tkt);

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0px";
    iframe.style.height = "0px";
    iframe.style.border = "none";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
    }

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 1000);
    }, 500);
  };

  const handleDownloadPdf = async () => {
    if (!selectedTicket) return;
    const html = generateHTML("a4");
    const wrapper = document.createElement("div");
    wrapper.innerHTML = html;
    
    wrapper.style.position = "absolute";
    wrapper.style.left = "-9999px";
    wrapper.style.width = "210mm";
    wrapper.style.minHeight = "297mm";
    wrapper.style.padding = "10mm";
    wrapper.style.backgroundColor = "white";
    document.body.appendChild(wrapper);

    try {
      const canvas = await html2canvas(wrapper, { scale: 2, useCORS: true, logging: false });
      const imgData = canvas.toDataURL('image/jpeg', 1.0);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Servis_Formu_${(selectedTicket.id.length > 20 ? selectedTicket.id.split("-")[0].toUpperCase() : selectedTicket.id)}.pdf`);
    } catch (err) {
      console.error(err);
      toast.error('PDF oluşturulurken hata oluştu.');
    } finally {
      document.body.removeChild(wrapper);
    }
    toast.success("PDF indirme başarıyla tamamlandı.");
  };

  const handleSendEmail = async () => {
    if (!selectedTicket) return;
    const customer = customers.find((c) => c.id === selectedTicket.customerId);
    if (!customer?.email) {
      toast.error("Müşterinin e-posta adresi bulunmuyor.");
      return;
    }

    const templateRaw =
      store.settings.email_template_service_ticket ||
      defaultTemplates.service_ticket;

    const emailContent = parseEmailTemplate(templateRaw, {
      FIRMA_ADI: store.settings.companyName || "Şirket Adı",
      MUSTERI_ADI: selectedTicket.customerName,
      TARIH: new Date().toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
      KAYIT_NO: (selectedTicket.id.length > 20 ? selectedTicket.id.split("-")[0].toUpperCase() : selectedTicket.id),
      CIHAZ: selectedTicket.deviceType,
      DURUM: selectedTicket.status,
      SIKAYET: selectedTicket.issueDescription || "-",
      TUTAR: selectedTicket.totalCost
        ? selectedTicket.totalCost.toLocaleString("tr-TR", {
            style: "currency",
            currency: "TRY",
          })
        : "0,00 ₺",
      FIRMA_ADRES: store.settings.address || "-",
      FIRMA_TELEFON: store.settings.phone || "-",
      FIRMA_MAIL: store.settings.email || "-",
    });

    const loadingToast = toast.loading("E-posta gönderiliyor...");

    try {
      const html = generateHTML("a4");
      const wrapper = document.createElement("div");
      wrapper.innerHTML = html;
      wrapper.style.position = "absolute";
      wrapper.style.left = "-9999px";
      wrapper.style.width = "210mm";
      wrapper.style.minHeight = "297mm";
      wrapper.style.padding = "10mm";
      wrapper.style.backgroundColor = "white";
      document.body.appendChild(wrapper);

      const canvas = await html2canvas(wrapper, { scale: 2, useCORS: true, logging: false });
      const imgData = canvas.toDataURL('image/jpeg', 1.0);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      
      const pdfBase64DataUri = pdf.output("datauristring");
      
      document.body.removeChild(wrapper);

      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-tenant-id":
            localStorage.getItem("esila_tenant_id") || "1111111111",
        },
        body: JSON.stringify({
          to: customer.email,
          subject: `Servis Kayıt Formu - ${(selectedTicket.id.length > 20 ? selectedTicket.id.split("-")[0].toUpperCase() : selectedTicket.id)}`,
          html: emailContent,
          wrapped: true,
          attachments: [
            {
              filename: `Servis_Formu_${(selectedTicket.id.length > 20 ? selectedTicket.id.split("-")[0].toUpperCase() : selectedTicket.id)}.pdf`,
              path: pdfBase64DataUri,
            },
          ],
        }),
      });

      if (res.ok) {
        toast.success(
          `${customer.email} adresine servis formu başarıyla gönderildi.`,
          { id: loadingToast },
        );
      } else {
        const err = await res.json();
        toast.error(
          "E-posta gönderilemedi: " + (err.error || "Bilinmeyen hata"),
          { id: loadingToast },
        );
      }
    } catch (err) {
      console.error(err);
      toast.error("Göderim sırasında bir hata oluştu.", { id: loadingToast });
    }
  };

  const handleBulkEmail = async () => {
    if (selectedTicketIds.size === 0) {
      toast.error("Lütfen mail gönderilecek kayıtları seçin.");
      return;
    }

    const ticketsToSend = filteredTickets.filter((t) =>
      selectedTicketIds.has(t.id),
    );

    if (ticketsToSend.length === 0) {
      toast.error("Toplu mail gönderilecek kayıt bulunamadı.");
      return;
    }

    const templateRaw =
      store.settings.email_template_service_ticket ||
      defaultTemplates.service_ticket;

    const loadingToast = toast.loading("Toplu e-posta gönderimi başlatıldı...");
    let successCount = 0;

    for (const ticket of ticketsToSend) {
      const customer = customers.find((c) => c.id === ticket.customerId);
      if (customer?.email) {
        const emailContent = parseEmailTemplate(templateRaw, {
          FIRMA_ADI: store.settings.companyName || "Şirket Adı",
          MUSTERI_ADI: ticket.customerName,
          TARIH: new Date().toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
          KAYIT_NO: (ticket.id.length > 20 ? ticket.id.split("-")[0].toUpperCase() : ticket.id),
          CIHAZ: ticket.deviceType,
          DURUM: ticket.status,
          SIKAYET: ticket.issueDescription || "-",
          TUTAR: ticket.totalCost
            ? ticket.totalCost.toLocaleString("tr-TR", {
                style: "currency",
                currency: "TRY",
              })
            : "0,00 ₺",
          FIRMA_ADRES: store.settings.address || "-",
          FIRMA_TELEFON: store.settings.phone || "-",
          FIRMA_MAIL: store.settings.email || "-",
        });

        try {
          const fakeTarget = { ...ticket };

          const taxRate = fakeTarget.taxRate || 20;
          const materialsTotal = fakeTarget.materialsUsed.reduce(
            (acc, m) => acc + m.quantity * m.unitPrice,
            0,
          );
          const subtotal = materialsTotal + (fakeTarget.laborFee || 0);
          const vatAmount = subtotal * (taxRate / 100);

          const isA4 = true;
          const materialsHtml = fakeTarget.materialsUsed
            .map(
              (m) => `
            <tr>
              <td style="padding: 4px 0">${m.productName}</td>
              <td style="padding: 4px 0; text-align: center;">${m.quantity} ${m.unit || 'Adet'}</td>
              <td style="padding: 4px 0; text-align: right;">${m.unitPrice.toLocaleString("tr-TR")} ₺</td>
              <td style="padding: 4px 0; text-align: right;">${(m.quantity * m.unitPrice).toLocaleString("tr-TR")} ₺</td>
            </tr>
          `,
            )
            .join("");

          const laborHtml =
            fakeTarget.laborFee > 0
              ? `
            <tr>
              <td colspan="3" style="padding: 4px 0; border-top: 1px dashed #ccc; font-weight: bold;">İşçilik Ücreti</td>
              <td style="padding: 4px 0; text-align: right; border-top: 1px dashed #ccc; font-weight: bold;">${fakeTarget.laborFee.toLocaleString("tr-TR")} ₺</td>
            </tr>
          `
              : "";

          const html = `
            <!DOCTYPE html>
            <html>
              <head>
                <style>
                  @page { size: A4 portrait; margin: 10mm; }
                  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; font-size: 12px; line-height: 1.4; width: 190mm; margin: 0 auto; }
                  table { width: 100%; border-collapse: collapse; margin-top: 15px; text-align: left; font-size: 11px;}
                  th { border-bottom: 1px solid #000; padding-bottom: 5px; }
                  td { padding: 4px 0; border-bottom: 1px solid #eee; }
                </style>
              </head>
              <body>
                <div style="text-align:center; margin-bottom: 20px; border-bottom: 2px solid ${store.settings?.invoiceTemplate_color || '#10b981'}; padding-bottom: 10px;">
                  ${store.settings?.companyLogo ? `<img src="${store.settings.companyLogo}" style="max-height: 80px; object-fit: contain; margin-bottom: 10px;" />` : ''}
                  <h1 style="color: ${store.settings?.invoiceTemplate_color || '#065f46'}; margin: 0;">Servis Formu</h1>
                  ${store.settings?.companyName ? `<p style="margin: 5px 0;">${store.settings.companyName}</p>` : ''}
                  <p style="font-size: 10px; color: #666; margin: 0;">Yazdırılma: ${new Date().toLocaleString('tr-TR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                </div>
                <p><strong>Müşteri:</strong> ${fakeTarget.customerName}</p>
                <p><strong>Cihaz:</strong> ${fakeTarget.deviceType}</p>
                <table>
                  <thead><tr><th>Ürün</th><th style="text-align:center;">Miktar</th><th style="text-align:right;">Birim Fiyat</th><th style="text-align:right;">Toplam</th></tr></thead>
                  <tbody>${materialsHtml}${laborHtml}</tbody>
                </table>
                <div style="text-align: right; margin-top: 20px;">
                  <p>Ara Toplam: ${subtotal.toLocaleString("tr-TR")} ₺</p>
                  <p>KDV: ${vatAmount.toLocaleString("tr-TR")} ₺</p>
                  <h3>Genel Toplam: ${fakeTarget.totalCost.toLocaleString("tr-TR")} ₺</h3>
                </div>
                ${(() => {
                  const esc = (v: unknown) =>
                    String(v ?? "")
                      .replace(/&/g, "&amp;")
                      .replace(/</g, "&lt;")
                      .replace(/>/g, "&gt;")
                      .replace(/"/g, "&quot;")
                      .replace(/'/g, "&#39;");
                  const ibanVal = resolvedCompanyBank.iban;
                  if (!ibanVal) return "";
                  return `<div style="margin-top: 16px; padding: 10px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 11px;">
                    <div style="font-weight: bold; margin-bottom: 4px;">BANKA / HAVALE - EFT BİLGİLERİ</div>
                    ${resolvedCompanyBank.companyName ? `<div><strong>Hesap Sahibi:</strong> ${esc(resolvedCompanyBank.companyName)}</div>` : ""}
                    ${resolvedCompanyBank.bankName ? `<div><strong>Banka:</strong> ${esc(resolvedCompanyBank.bankName)}</div>` : ""}
                    <div style="font-family: monospace; font-weight: bold; margin-top: 2px;">IBAN: ${esc(ibanVal)}</div>
                  </div>`;
                })()}
              </body>
            </html>
          `;

          const wrapper = document.createElement("div");
          wrapper.innerHTML = html;
          wrapper.style.position = "absolute";
          wrapper.style.left = "-9999px";
          wrapper.style.width = "210mm";
          wrapper.style.minHeight = "297mm";
          wrapper.style.padding = "10mm";
          wrapper.style.backgroundColor = "white";
          document.body.appendChild(wrapper);
          
          const canvas = await html2canvas(wrapper, { scale: 2, useCORS: true, logging: false });
          const imgData = canvas.toDataURL('image/jpeg', 1.0);
          const pdf = new jsPDF('p', 'mm', 'a4');
          const pdfWidth = pdf.internal.pageSize.getWidth();
          const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
          pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
          
          const pdfBase64DataUri = pdf.output("datauristring");
            
          document.body.removeChild(wrapper);

          const res = await fetch("/api/send-email", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-tenant-id":
                localStorage.getItem("esila_tenant_id") || "1111111111",
            },
            body: JSON.stringify({
              to: customer.email,
              subject: `Servis Bilgilendirmesi - ${(ticket.id.length > 20 ? ticket.id.split("-")[0].toUpperCase() : ticket.id)}`,
              html: emailContent,
              wrapped: true,
              attachments: [
                {
                  filename: `Servis_Formu_${(ticket.id.length > 20 ? ticket.id.split("-")[0].toUpperCase() : ticket.id)}.pdf`,
                  path: pdfBase64DataUri,
                },
              ],
            }),
          });
          
          if (res.ok) {
            successCount++;
          }
        } catch (e) {
          console.error("Mail gönderim hatası:", e);
        }
      }
    }

    if (successCount > 0) {
      toast.success(`${successCount} müşteriye toplu mail gönderildi.`, {
        id: loadingToast,
      });
      setSelectedTicketIds(new Set());
    } else {
      toast.error("Geçerli e-posta adresine sahip müşteri bulunamadı.", {
        id: loadingToast,
      });
    }
  };

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-500">
        <Wrench size={48} className="mb-4 opacity-50" />
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>Arizalar modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Arıza / Servis Formları
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            Teknik servis ve onarım süreçlerini yönetin
          </p>
        </div>

        {canCreate && (
          <button
            onClick={() => {
              setFormData(INITIAL_FORM);
              setIsModalOpen(true);
            }}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-2 font-medium"
          >
            <Plus size={20} />
            Yeni Arıza Kaydı
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="border-b border-gray-200">
          <nav className="flex space-x-8 px-4" aria-label="Tabs">
            <button
              onClick={() => setActiveTab("all")}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${activeTab === "all" ? "border-emerald-500 text-emerald-600" : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"}`}
            >
              Tüm Arızalar
            </button>
            <button
              onClick={() => setActiveTab("maintenance")}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${activeTab === "maintenance" ? "border-emerald-500 text-emerald-600" : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"}`}
            >
              Periyodik Bakımlar
            </button>
            <button
              onClick={() => setActiveTab("checklist")}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${activeTab === "checklist" ? "border-emerald-500 text-emerald-600" : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"}`}
            >
              Tesisat Kontrol Bakım Listesi
            </button>
          </nav>
        </div>
        {activeTab !== "checklist" && (
          <>
            <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-4 justify-between items-center">
              <div className="relative w-full max-w-lg flex flex-col sm:flex-row gap-3 flex-1">
                <div className="relative flex-1">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    size={20}
                  />
                  <input
                    type="text"
                    placeholder="Müşteri, cihaz veya seri no ara..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all"
                  />
                </div>
                {activeTab === "maintenance" && (
                  <input
                    type="month"
                    value={maintenanceMonthStr}
                    onChange={(e) => setMaintenanceMonthStr(e.target.value)}
                    className="w-full sm:w-48 border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700 outline-none focus:border-emerald-500"
                    title="Aylık Bakım Filtresi"
                  />
                )}
                <button
                  onClick={() => setWaBulkOpen(true)}
                  className="flex items-center gap-2 bg-green-50 text-green-700 hover:bg-green-100 px-4 py-2 rounded-lg font-medium transition-colors"
                  title="Seçili veya Filtrelenmiş Kayıtlara Toplu WhatsApp Business Gönder"
                >
                  <MessageCircle size={18} />
                  <span className="hidden sm:inline">Toplu WhatsApp</span>
                </button>
                <button
                  onClick={handleBulkEmail}
                  className="flex items-center gap-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-4 py-2 rounded-lg font-medium transition-colors"
                  title="Filtrelenmiş Listeye Toplu Mail Gönder"
                >
                  <Send size={18} />
                  <span className="hidden sm:inline">Toplu Mail</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="p-4 w-12">
                      <input
                        type="checkbox"
                        checked={
                          filteredTickets.length > 0 &&
                          selectedTicketIds.size === filteredTickets.length
                        }
                        onChange={toggleAllSelection}
                        className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      />
                    </th>
                    <th className="p-4 font-semibold text-gray-600">Tarih</th>
                    <th className="p-4 font-semibold text-gray-600">Müşteri</th>
                    <th className="p-4 font-semibold text-gray-600">
                      Cihaz / Seri No
                    </th>
                    {activeTab === "maintenance" && (
                      <th className="p-4 font-semibold text-gray-600">
                        Sonraki Bakım
                      </th>
                    )}
                    <th className="p-4 font-semibold text-gray-600">
                      Atanan Personel
                    </th>
                    <th className="p-4 font-semibold text-gray-600">Durum</th>
                    <th className="p-4 font-semibold text-gray-600">Tutar</th>
                    <th className="p-4 font-semibold text-gray-600">
                      İşlemler
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedTickets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={activeTab === "maintenance" ? 9 : 8}
                        className="p-8 text-center text-gray-500"
                      >
                        Henüz kayıtlı arıza formu bulunmuyor.
                      </td>
                    </tr>
                  ) : (
                    paginatedTickets.map((ticket) => (
                      <tr
                        key={ticket.id}
                        className="border-b border-gray-100 hover:bg-gray-50/50 transition-colors"
                      >
                        <td className="p-4">
                          <input
                            type="checkbox"
                            checked={selectedTicketIds.has(ticket.id)}
                            onChange={() => toggleTicketSelection(ticket.id)}
                            className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                          />
                        </td>
                        <td className="p-4 text-gray-600">
                          {new Date(ticket.dateCreated).toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="p-4 font-medium text-gray-800">
                          {ticket.customerName}
                        </td>
                        <td className="p-4 text-gray-600">
                          <div>{ticket.deviceType}</div>
                          {ticket.serialNumber && (
                            <div className="text-xs text-gray-400 uppercase tracking-wider">
                              {ticket.serialNumber}
                            </div>
                          )}
                        </td>
                        {activeTab === "maintenance" && (
                          <td className="p-4 text-gray-600 font-medium">
                            {ticket.nextMaintenanceDate
                              ? new Date(
                                  ticket.nextMaintenanceDate,
                                ).toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
                              : "-"}
                          </td>
                        )}
                        <td className="p-4 text-gray-600">
                          {ticket.personnelName || (
                            <span className="text-gray-400 italic">
                              Atanmamış
                            </span>
                          )}
                        </td>
                        <td className="p-4">
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-medium border ${getStatusColor(ticket.status)}`}
                          >
                            {ticket.status}
                          </span>
                        </td>
                        <td className="p-4 font-medium text-gray-800">
                          {ticket.totalCost > 0
                            ? ticket.totalCost.toLocaleString("tr-TR", {
                                style: "currency",
                                currency: "TRY",
                              })
                            : "-"}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => openDetail(ticket)}
                              className="text-blue-600 hover:bg-blue-50 p-2 rounded-lg transition-colors flex items-center gap-1 text-sm font-medium"
                            >
                              Yönet <ChevronRight size={16} />
                            </button>
                            {ticket.status !== ServiceTicketStatus.CANCELLED && (() => {
                              const linkedOrder = findConvertedOrder(ticket);
                              const isConverted = Boolean(ticket.isConvertedToOrder || linkedOrder);
                              return isConverted ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"
                                  title={`Sipariş No: ${linkedOrder?.id || ticket.convertedOrderId || ""}`}
                                >
                                  <CheckCircle size={13} />
                                  Sipariş
                                </span>
                              ) : (
                                <button
                                  onClick={() => convertTicketToOrder(ticket)}
                                  className="text-emerald-600 hover:bg-emerald-50 p-1.5 rounded-lg transition-colors"
                                  title="Siparişe Çevir"
                                >
                                  <ShoppingCart size={16} />
                                </button>
                              );
                            })()}
                            <button
                              onClick={() => openTicketWhatsApp(ticket)}
                              className="text-green-600 hover:bg-green-50 p-1.5 rounded-lg transition-colors"
                              title="WhatsApp Business ile Bildir"
                            >
                              <MessageCircle size={16} />
                            </button>
                            <button
                              onClick={() => setPaytrTicketModal(ticket)}
                              className="text-indigo-600 hover:bg-indigo-50 p-1.5 rounded-lg transition-colors"
                              title="PayTR Tahsilat / Ödeme Linki Gönder"
                            >
                              <CreditCard size={16} />
                            </button>
                            <div className="w-px h-4 bg-gray-200 mx-1"></div>
                            {canEdit && (
                              <button
                                onClick={() => openEditTicket(ticket)}
                                className="text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 p-1.5 rounded-lg transition-colors"
                                title="Düzenle"
                              >
                                <Edit2 size={16} />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                onClick={() => handleDeleteTicket(ticket.id)}
                                className="text-gray-500 hover:text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors"
                                title="Sil"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination 
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              itemsPerPage={itemsPerPage}
              onItemsPerPageChange={setItemsPerPage}
              totalItems={filteredTickets.length}
            />
          </>
        )}

        {activeTab === "checklist" && (
          <div className="p-6 md:p-8 animate-fade-in">
            <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">
              Tesisat Bakım & Kontrol Listesi Şablonu
            </h3>
            <p className="text-sm text-gray-600 mb-6">
              Burada eklediğiniz maddeler, yeni oluşturduğunuz Arıza/Bakım
              formlarında kontrol listesi olarak yer alacaktır. Teknisyenler
              onarım sırasında bu maddeleri form üzerinden kontrol edebilir.
            </p>

            <div className="max-w-2xl bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
              <div className="p-4 bg-gray-50 flex gap-2 border-b border-gray-200">
                <input
                  type="text"
                  id="new-checklist-item"
                  placeholder="Yeni kontrol maddesi ekle..."
                  className="flex-1 px-4 py-2 text-sm border border-gray-200 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                  onKeyPress={(e) => {
                    if (e.key === "Enter") {
                      const val = e.currentTarget.value.trim();
                      if (val) {
                        const currentTemplate =
                          store.settings?.plumbingChecklistTemplate || [];
                        store.setSettings({
                          ...store.settings,
                          plumbingChecklistTemplate: [...currentTemplate, val],
                        });
                        e.currentTarget.value = "";
                      }
                    }
                  }}
                />
                <button
                  onClick={() => {
                    const input = document.getElementById(
                      "new-checklist-item",
                    ) as HTMLInputElement;
                    if (input && input.value.trim()) {
                      const val = input.value.trim();
                      const currentTemplate =
                        store.settings?.plumbingChecklistTemplate || [];
                      store.setSettings({
                        ...store.settings,
                        plumbingChecklistTemplate: [...currentTemplate, val],
                      });
                      input.value = "";
                    }
                  }}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium transition-colors"
                >
                  Madde Ekle
                </button>
              </div>
              <ul className="divide-y divide-gray-100">
                {!store.settings?.plumbingChecklistTemplate ||
                store.settings.plumbingChecklistTemplate.length === 0 ? (
                  <li className="p-8 text-center text-sm text-gray-500">
                    Henüz madde eklenmemiş.
                  </li>
                ) : (
                  store.settings.plumbingChecklistTemplate.map(
                    (item, index) => (
                      <li
                        key={index}
                        className="flex justify-between items-center p-4 hover:bg-gray-50 group"
                      >
                        <span className="text-sm text-gray-700 font-medium">
                          {item}
                        </span>
                        <button
                          onClick={() => {
                            const newList = [
                              ...(store.settings?.plumbingChecklistTemplate ||
                                []),
                            ];
                            newList.splice(index, 1);
                            store.setSettings({
                              ...store.settings,
                              plumbingChecklistTemplate: newList,
                            });
                          }}
                          className="text-gray-400 hover:text-red-500 hover:bg-red-50 p-2 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                          title="Listeden Kaldır"
                        >
                          <XCircle size={20} />
                        </button>
                      </li>
                    ),
                  )
                )}
              </ul>
            </div>
          </div>
        )}
      </div>

      <ServiceTicketFormModal
        key={`${isModalOpen ? "open" : "closed"}-${formData.id || "new"}`}
        isOpen={isModalOpen}
        formData={formData}
        setFormData={setFormData}
        customers={customers}
        personnel={personnel}
        serviceTickets={serviceTickets}
        companyName={store.settings?.companyName}
        nextTicketCode={`${store.settings.prefix_service || "SRV"}-${store.settings.next_service_id || 1001}`}
        speechSupported={supported}
        isListening={isListening}
        activeSpeechField={activeSpeechField}
        onStartListening={startListening}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveTicket}
      />

      {isDetailModalOpen && selectedTicket && (
        <div className="fixed inset-0 bg-gray-500/75 flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50 flex-wrap gap-4">
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                  <Settings className="text-emerald-600" />
                  Arıza Formu Detayı
                </h3>
                {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                  selectedTicket.status !== ServiceTicketStatus.CANCELLED && (
                    hasUnsavedDetailChanges ? (
                      <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                        Kaydedilmemiş değişiklik
                      </span>
                    ) : detailSavedAt ? (
                      <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                        Kaydedildi · {detailSavedAt}
                      </span>
                    ) : null
                  )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {selectedTicket.status !== ServiceTicketStatus.CANCELLED && (() => {
                  const linkedOrder = findConvertedOrder(selectedTicket);
                  const isConverted = Boolean(selectedTicket.isConvertedToOrder || linkedOrder);
                  const orderRef = linkedOrder?.id || selectedTicket.convertedOrderId;
                  return isConverted ? (
                    <span
                      className="flex items-center gap-1.5 bg-emerald-50 text-emerald-700 px-3 py-1.5 rounded-lg text-sm font-medium border border-emerald-200"
                      title={orderRef ? `Sipariş No: ${orderRef}` : "Siparişe çevrildi"}
                    >
                      <CheckCircle size={15} />
                      Siparişe Çevrildi{orderRef ? ` (${orderRef})` : ""}
                    </span>
                  ) : (
                    <button
                      onClick={() => {
                        const latest = hasUnsavedDetailChanges
                          ? saveTicketForm({ silent: true }) || selectedTicket
                          : selectedTicket;
                        convertTicketToOrder(latest);
                      }}
                      className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-sm font-medium transition-colors shadow-sm"
                      title="Arıza formunu tüm ürün ve işçilik kalemleriyle siparişe dönüştür"
                    >
                      <ShoppingCart size={16} />
                      Siparişe Çevir
                    </button>
                  );
                })()}
                {selectedTicket.status === "Tamamlandı" && (
                  <button
                    onClick={() => convertTicketToInvoiceDraft(selectedTicket)}
                    className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-indigo-200"
                    title="Faturaya Çevir (Taslak)"
                  >
                    <FileText size={16} />
                    Faturaya Çevir
                  </button>
                )}
                <button
                  onClick={() => setIsQRModalOpen(true)}
                  className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-gray-200"
                  title="QR Kod oluştur"
                >
                  <QrCode size={16} />
                  QR Kod
                </button>
                <button
                  onClick={() => {
                    const latest = hasUnsavedDetailChanges
                      ? saveTicketForm({ silent: true }) || selectedTicket
                      : selectedTicket;
                    if (latest) openTicketWhatsApp(latest);
                  }}
                  className="flex items-center gap-2 bg-green-50 hover:bg-green-100 text-green-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-green-200"
                  title="Müşteriye WhatsApp Business Mesajı Gönder"
                >
                  <MessageCircle size={16} />
                  WhatsApp
                </button>
                <button
                  onClick={() => {
                    if (hasUnsavedDetailChanges) saveTicketForm({ silent: true });
                    handleSendEmail();
                  }}
                  className="flex items-center gap-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-emerald-200"
                  title="Müşteriye E-Posta Gönder"
                >
                  <Mail size={16} />
                  Mail Gönder
                </button>
                <button
                  onClick={() => {
                    if (hasUnsavedDetailChanges) saveTicketForm({ silent: true });
                    handleDownloadPdf();
                  }}
                  className="flex items-center gap-2 bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-blue-200"
                >
                  <Download size={16} />
                  PDF İndir
                </button>
                <button
                  onClick={() => {
                    if (hasUnsavedDetailChanges) saveTicketForm({ silent: true });
                    handlePrint("thermal");
                  }}
                  className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-gray-200"
                >
                  <Printer size={16} />
                  Fiş (80mm)
                </button>
                <button
                  onClick={() => {
                    if (hasUnsavedDetailChanges) saveTicketForm({ silent: true });
                    handlePrint("barcode");
                  }}
                  className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-gray-200"
                >
                  <Printer size={16} />
                  Barkod
                </button>
                <button
                  onClick={() => {
                    if (hasUnsavedDetailChanges) saveTicketForm({ silent: true });
                    handlePrint("a4");
                  }}
                  className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-gray-200"
                >
                  <Printer size={16} />
                  A4 Yazdır
                </button>
                <span
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border ${getStatusColor(selectedTicket.status)}`}
                >
                  {selectedTicket.status}
                </span>
                <button
                  onClick={closeDetailModal}
                  className="text-gray-400 hover:text-gray-600 ml-2"
                >
                  <XCircle size={28} />
                </button>
              </div>
            </div>

            <div className="p-6 flex-1 overflow-y-auto grid md:grid-cols-3 gap-6">
              <div className="md:col-span-1 border-r border-gray-100 pr-6 space-y-6">
                <div>
                  <h4 className="font-semibold text-gray-700 border-b pb-2 mb-3">
                    Genel Bilgiler
                  </h4>
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="text-gray-500">Müşteri</p>
                      <p className="font-medium text-gray-800">
                        {selectedTicket.customerName}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Cihaz</p>
                      <p className="font-medium text-gray-800">
                        {selectedTicket.deviceType}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Seri No</p>
                      <p className="font-medium text-gray-800">
                        {selectedTicket.serialNumber || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Personel</p>
                      <p className="font-medium text-gray-800">
                        {selectedTicket.personnelName || "-"}
                      </p>
                    </div>
                  </div>
                </div>

                {resolvedCompanyBank.iban && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wide flex items-center gap-1.5">
                        <Landmark size={14} className="text-emerald-600 shrink-0" />
                        Firma Banka / IBAN
                      </h4>
                      <button
                        type="button"
                        onClick={async () => {
                          await copyToClipboard(resolvedCompanyBank.iban.replace(/\s+/g, ""));
                          setCopiedCompanyIban(true);
                          toast.success("Firma IBAN numarası kopyalandı.");
                          setTimeout(() => setCopiedCompanyIban(false), 2000);
                        }}
                        className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-lg inline-flex items-center gap-1 transition-colors"
                      >
                        {copiedCompanyIban ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                        {copiedCompanyIban ? "Kopyalandı" : "Kopyala"}
                      </button>
                    </div>
                    {resolvedCompanyBank.companyName && (
                      <p className="text-xs text-gray-700 truncate">
                        <span className="text-gray-500">Alıcı:</span> {resolvedCompanyBank.companyName}
                      </p>
                    )}
                    {resolvedCompanyBank.bankName && (
                      <p className="text-xs text-gray-700 truncate">
                        <span className="text-gray-500">Banka:</span> {resolvedCompanyBank.bankName}
                      </p>
                    )}
                    <p className="text-xs font-mono font-bold text-emerald-900 break-all">
                      {resolvedCompanyBank.iban}
                    </p>
                  </div>
                )}

                <div>
                  <h4 className="font-semibold text-gray-700 border-b pb-2 mb-3">
                    Şikayet Açıklaması
                  </h4>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">
                    {selectedTicket.issueDescription}
                  </p>
                </div>

                <div>
                  <h4 className="font-semibold text-gray-700 border-b pb-2 mb-3">
                    Tesisat Kontrol Bakım Listesi
                  </h4>

                  <div className="space-y-2">
                    {(!selectedTicket.plumbingChecklist ||
                      selectedTicket.plumbingChecklist.length === 0) && (
                      <p className="text-sm text-gray-500 italic">
                        Maddeler ayarlardan eklenebilir. Bu arızada kontrol
                        maddesi yok.
                      </p>
                    )}
                    {selectedTicket.plumbingChecklist?.map((item, i) => (
                      <label
                        key={i}
                        className="flex items-start gap-3 p-2 rounded hover:bg-gray-50 cursor-pointer border border-transparent hover:border-gray-100 transition-colors group"
                      >
                        <input
                          type="checkbox"
                          checked={item.isChecked}
                          onChange={() => toggleChecklistItem(i)}
                          disabled={
                            selectedTicket.status ===
                              ServiceTicketStatus.COMPLETED ||
                            selectedTicket.status ===
                              ServiceTicketStatus.CANCELLED
                          }
                          className="mt-1 flex-shrink-0 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500 disabled:opacity-50"
                        />
                        <span
                          className={`text-sm flex-1 ${item.isChecked ? "text-gray-400 line-through" : "text-gray-700"}`}
                        >
                          {item.itemName}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="md:col-span-2 flex flex-col h-full space-y-6">
                {/* Material Usage */}
                <div>
                  <h4 className="font-semibold text-gray-700 border-b pb-2 mb-4">
                    Kullanılan Malzemeler
                  </h4>

                  {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                    selectedTicket.status !== ServiceTicketStatus.CANCELLED && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-4 w-full max-w-xl">
                        <select
                          className="flex-1 min-w-0 p-2 text-sm rounded-lg border border-gray-200 outline-none truncate"
                          value={selectedProductToAdd}
                          onChange={(e) =>
                            setSelectedProductToAdd(e.target.value)
                          }
                        >
                          <option value="">Ürün Seçin</option>
                          <optgroup label="Merkez Depo (Stok)">
                              {getActiveProducts(products).map((p) => (
                                <option key={'depo_' + p.id} value={'depo_' + p.id}>
                                  {p.name} ({p.price} ₺) - Stok: {p.stock}
                                </option>
                              ))}
                          </optgroup>
                          {selectedTicket.personnelId && (store.personnel.find(p => p.id === selectedTicket.personnelId)?.fixtures?.length ?? 0) > 0 && (
                              <optgroup label="Personel Zimmeti">
                                  {store.personnel.find(p => p.id === selectedTicket.personnelId)?.fixtures?.map(f => {
                                      const basePrice = products.find(x => x.id === f.productId)?.price || 0;
                                      return (
                                          <option key={'zimmet_' + f.id} value={'zimmet_' + f.id}>
                                            {f.productName} ({basePrice} ₺) - Zimmet: {f.quantity}
                                          </option>
                                      );
                                  })}
                              </optgroup>
                          )}
                        </select>
                        <QuantityInput
                          value={quantityToAdd}
                          onChange={setQuantityToAdd}
                          min={0.01}
                          size="md"
                          className="shrink-0"
                          ariaLabel="Kullanılan malzeme miktarı"
                        />
                        <button
                          onClick={addMaterialToTicket}
                          className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 sm:py-0 whitespace-nowrap rounded-lg font-medium transition-colors"
                        >
                          Ekle
                        </button>
                      </div>
                    )}

                  <div className="border border-gray-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-sm text-left min-w-[400px]">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="p-2 border-b text-gray-600">Ürün</th>
                          <th className="p-2 border-b text-gray-600">Miktar</th>
                          <th className="p-2 border-b text-gray-600">Fiyat</th>
                          <th className="p-2 border-b text-gray-600 text-right">
                            Toplam
                          </th>
                          {selectedTicket.status !==
                            ServiceTicketStatus.COMPLETED && (
                            <th className="p-2 border-b w-10"></th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {selectedTicket.materialsUsed.map((m, i) => (
                          <tr
                            key={i}
                            className="border-b last:border-0 hover:bg-gray-50"
                          >
                            <td className="p-2">{m.productName}</td>
                            <td className="p-2">{m.quantity} {m.unit || 'Adet'}</td>
                            <td className="p-2">
                              {m.unitPrice.toLocaleString("tr-TR", {
                                minimumFractionDigits: 2,
                              })}{" "}
                              ₺
                            </td>
                            <td className="p-2 text-right font-medium">
                              {(m.quantity * m.unitPrice).toLocaleString(
                                "tr-TR",
                                { minimumFractionDigits: 2 },
                              )}{" "}
                              ₺
                            </td>
                            {selectedTicket.status !==
                              ServiceTicketStatus.COMPLETED && (
                              <td className="p-2 text-center">
                                <button
                                  onClick={() => removeMaterial(i)}
                                  className="text-red-500 hover:text-red-700"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                        {selectedTicket.materialsUsed.length === 0 && (
                          <tr>
                            <td
                              colSpan={5}
                              className="p-4 text-center text-gray-500"
                            >
                              Henüz malzeme eklenmedi.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Resolution Notes */}
                <div className="mt-2 flex-1">
                  <div className="flex justify-between items-center border-b pb-2 mb-3">
                    <h4 className="font-semibold text-gray-700">
                      Yapılan İşlemler / Çözüm Detayları
                    </h4>
                    {supported && selectedTicket.status !== ServiceTicketStatus.COMPLETED && selectedTicket.status !== ServiceTicketStatus.CANCELLED && (
                       <button
                         type="button"
                         onClick={() => startListening('resolutionNotes', (text) => {
                            setSelectedTicket((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    resolutionNotes: prev.resolutionNotes
                                      ? `${prev.resolutionNotes} ${text}`
                                      : text,
                                  }
                                : prev,
                            );
                            setHasUnsavedDetailChanges(true);
                         })}
                         className={`p-1.5 rounded-full flex items-center justify-center transition-colors ${
                           isListening && activeSpeechField === 'resolutionNotes' ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                         }`}
                         title={isListening && activeSpeechField === 'resolutionNotes' ? 'Dinlemeyi Durdur' : 'Sesle Yazdır'}
                       >
                         {isListening && activeSpeechField === 'resolutionNotes' ? <MicOff size={16} /> : <Mic size={16} />}
                       </button>
                    )}
                  </div>
                  {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                  selectedTicket.status !== ServiceTicketStatus.CANCELLED ? (
                    <textarea
                      className="w-full h-full min-h-[120px] p-3 rounded-lg border border-gray-200 outline-none focus:border-emerald-500 text-sm resize-y"
                      placeholder="Yapılan işlemleri, kullanılan yöntemleri detaylıca açıklayınız..."
                      value={selectedTicket.resolutionNotes || ""}
                      onChange={(e) => {
                        setSelectedTicket({
                          ...selectedTicket,
                          resolutionNotes: e.target.value,
                        });
                        setHasUnsavedDetailChanges(true);
                      }}
                    />
                  ) : (
                    <div className="bg-gray-50 border border-gray-100 rounded-lg p-4 text-sm text-gray-700 whitespace-pre-wrap min-h-[100px]">
                      {selectedTicket.resolutionNotes || (
                        <span className="text-gray-400 italic">
                          Açıklama girilmemiş.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Labor and Totals */}
                <div className="grid grid-cols-2 gap-6 pt-4 border-t border-gray-100 mt-auto">
                  <div>
                    {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                    selectedTicket.status !== ServiceTicketStatus.CANCELLED ? (
                      <>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          İşçilik Ücreti
                        </label>
                        <input
                          type="number"
                          className="w-full p-2 rounded-lg border border-gray-200 outline-none focus:border-emerald-500"
                          value={
                            selectedTicket.laborFee === 0
                              ? ""
                              : selectedTicket.laborFee
                          }
                          onChange={(e) => {
                            const fee = Number(e.target.value) || 0;
                            const materialsTotal =
                              selectedTicket.materialsUsed.reduce(
                                (acc, m) => acc + m.quantity * m.unitPrice,
                                0,
                              );
                            const subtotal = materialsTotal + fee;
                            const newTotal =
                              subtotal +
                              subtotal * ((selectedTicket.taxRate ?? 20) / 100);
                            setSelectedTicket({
                              ...selectedTicket,
                              laborFee: fee,
                              totalCost: newTotal,
                            });
                            setHasUnsavedDetailChanges(true);
                          }}
                          placeholder="0.00"
                        />
                      </>
                    ) : (
                      <div>
                        <p className="text-gray-500 text-sm">İşçilik Ücreti</p>
                        <p className="font-medium text-gray-800">
                          {selectedTicket.laborFee.toLocaleString("tr-TR")} ₺
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="bg-emerald-50 rounded-lg p-4">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-emerald-800 font-medium">
                        Ara Toplam:
                      </span>
                      <span className="text-sm font-medium text-emerald-900">
                        {(() => {
                          const sub =
                            selectedTicket.materialsUsed.reduce(
                              (acc, m) => acc + m.quantity * m.unitPrice,
                              0,
                            ) + (selectedTicket.laborFee || 0);
                          return (
                            sub.toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            }) + " ₺"
                          );
                        })()}
                      </span>
                    </div>
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm text-emerald-800 font-medium">
                        KDV (%{selectedTicket.taxRate || 20}):
                      </span>
                      <span className="text-sm font-medium text-emerald-900">
                        {(() => {
                          const sub =
                            selectedTicket.materialsUsed.reduce(
                              (acc, m) => acc + m.quantity * m.unitPrice,
                              0,
                            ) + (selectedTicket.laborFee || 0);
                          const tax =
                            sub * ((selectedTicket.taxRate || 20) / 100);
                          return (
                            tax.toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            }) + " ₺"
                          );
                        })()}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-emerald-200/60">
                      <span className="text-sm font-bold text-emerald-900 uppercase tracking-wide">
                        Genel Toplam
                      </span>
                      <span className="text-2xl font-bold text-emerald-900">
                        {selectedTicket.totalCost.toLocaleString("tr-TR", {
                          style: "currency",
                          currency: "TRY",
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex flex-wrap justify-between items-center gap-3">
              <div className="flex flex-wrap items-center gap-4">
                {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                  selectedTicket.status !== ServiceTicketStatus.CANCELLED && (
                    <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700 bg-white p-2 px-3 border border-gray-200 rounded-lg shadow-sm">
                      <input
                        type="checkbox"
                        checked={isPaid}
                        onChange={(e) => setIsPaid(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      Peşin Tahsil Edildi
                    </label>
                  )}
                {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                selectedTicket.status !== ServiceTicketStatus.CANCELLED ? (
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-medium text-gray-700">
                      Periyodik Bakım (Ay):
                    </label>
                    <input
                      type="number"
                      min="1"
                      className="w-20 p-2 text-sm rounded-lg border border-gray-200 outline-none focus:border-emerald-500"
                      placeholder="Örn: 6"
                      value={maintenancePeriod}
                      onChange={(e) => {
                        setMaintenancePeriod(Number(e.target.value) || "");
                        setHasUnsavedDetailChanges(true);
                      }}
                    />
                  </div>
                ) : selectedTicket.maintenancePeriodMonths ? (
                  <div className="text-sm text-gray-600">
                    <span className="font-semibold">Sonraki Bakım: </span>
                    {new Date(
                      selectedTicket.nextMaintenanceDate!,
                    ).toLocaleString("tr-TR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}{" "}
                    ({selectedTicket.maintenancePeriodMonths} Ay Sonra)
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const latest = hasUnsavedDetailChanges
                      ? saveTicketForm({ silent: true }) || selectedTicket
                      : selectedTicket;
                    setPaytrTicketModal(latest);
                  }}
                  className="px-3.5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg transition-colors text-sm font-medium flex items-center gap-2 shadow-sm"
                  title="PayTR Sanal POS ile Tahsil Et veya Ödeme Linki Gönder"
                >
                  <CreditCard size={17} />
                  PayTR Tahsilat / Link
                </button>
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="px-3.5 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors text-sm font-medium"
                >
                  Kapat
                </button>
                {selectedTicket.status !== ServiceTicketStatus.COMPLETED &&
                  selectedTicket.status !== ServiceTicketStatus.CANCELLED && (
                    <>
                      <button
                        type="button"
                        onClick={() => saveTicketForm()}
                        className={`px-4 py-2 rounded-lg transition-colors text-sm font-semibold flex items-center gap-2 ${
                          hasUnsavedDetailChanges
                            ? "bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                            : "bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200"
                        }`}
                        title="Formdaki tüm bilgileri tamamlamadan kaydet (işlemde olarak sakla)"
                      >
                        <Save size={17} />
                        {hasUnsavedDetailChanges ? "Formu Kaydet" : "Kaydet"}
                      </button>
                      <button
                        type="button"
                        onClick={completeTicket}
                        disabled={
                          hasUnsavedDetailChanges ||
                          (selectedTicket.maintenancePeriodMonths
                            ? !maintenancePeriod ||
                              selectedTicket.plumbingChecklist?.some(
                                (item) => !item.isChecked,
                              ) ||
                              false
                            : false)
                        }
                        title={
                          hasUnsavedDetailChanges
                            ? "Önce 'Formu Kaydet' butonu ile formdaki değişiklikleri kaydedin."
                            : selectedTicket.maintenancePeriodMonths &&
                                (!maintenancePeriod ||
                                  selectedTicket.plumbingChecklist?.some(
                                    (item) => !item.isChecked,
                                  ))
                              ? "Lütfen tüm bakım maddelerini işaretleyin ve Periyodik Bakım Süresi'ni giriniz."
                              : "Arıza onarımı bittiğinde formu tamamlayıp işlemi sonlandırın."
                        }
                        className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-semibold flex items-center gap-2"
                      >
                        <CheckCircle size={18} />
                        Formu Tamamla
                      </button>
                    </>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}

      {isQRModalOpen && selectedTicket && (
        <div
          className="fixed inset-0 bg-gray-500/75 flex items-center justify-center p-4 z-[60] animate-fade-in"
          onClick={() => setIsQRModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <QrCode className="text-emerald-600" />
                Bakım Formu QR Code
              </h3>
              <button
                onClick={() => setIsQRModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <XCircle size={24} />
              </button>
            </div>
            <div className="p-8 flex flex-col items-center justify-center bg-white">
              <div className="p-4 bg-white border border-gray-200 rounded-xl shadow-sm mb-4">
                <QRCodeSVG
                  value={`${window.location.origin}?public_form=${selectedTicket.id}&type=ticket&t=${localStorage.getItem('esila_tenant_id') || '1111111111'}`}
                  size={200}
                  level="M"
                  includeMargin={false}
                />
                <p className="text-center font-medium text-gray-500 mt-2 text-sm">
                  Form Görüntüleme
                </p>
              </div>
              <p className="text-sm text-gray-500 text-center font-medium">
                Müşteri bu kodu taratarak <br /> bakım formuna erişebilir.
              </p>
            </div>
          </div>
        </div>
      )}
      <WhatsAppSendModal
        isOpen={Boolean(waTicketModal)}
        onClose={() => setWaTicketModal(null)}
        module="ariza"
        title="Arıza / Teknik Servis WhatsApp Bildirimi"
        recipientName={waTicketModal?.recipientName || ""}
        phone={waTicketModal?.phone || ""}
        entityId={waTicketModal?.entityId}
        initialMessage={waTicketModal?.message || ""}
        presetTemplates={waTicketModal?.presets}
      />

      <WhatsAppSendModal
        isOpen={waBulkOpen}
        onClose={() => setWaBulkOpen(false)}
        module="ariza"
        title="Toplu Arıza / Servis WhatsApp Gönderimi"
        bulkRecipients={(selectedTicketIds.size > 0
          ? filteredTickets.filter((t) => selectedTicketIds.has(t.id))
          : filteredTickets
        ).map((t) => {
          const customer = customers.find((c) => c.id === t.customerId);
          const shortId = t.id.length > 20 ? t.id.split("-")[0].toUpperCase() : t.id;
          return {
            entityId: t.id,
            recipientName: t.customerName,
            phone: customer?.phone || "",
            message: buildArizaWhatsAppMessage({
              customerName: t.customerName,
              ticketId: shortId,
              deviceType: t.deviceType,
              status: t.status,
              cost: t.totalCost,
              notes: t.resolutionNotes,
              companyName: store.settings?.companyName || "Teknik Servis",
              mode: activeTab === "maintenance" ? "bakim" : "durum",
            }),
          };
        })}
      />

      {paytrTicketModal && (() => {
        const ticketCust = customers.find((c) => c.id === paytrTicketModal.customerId);
        const shortId = paytrTicketModal.id.length > 20
          ? paytrTicketModal.id.split("-")[0].toUpperCase()
          : paytrTicketModal.id;
        return (
          <PaytrPaymentModal
            isOpen={true}
            onClose={() => setPaytrTicketModal(null)}
            module="ariza"
            defaultTab="link"
            entityId={paytrTicketModal.id}
            customerId={paytrTicketModal.customerId}
            customerName={paytrTicketModal.customerName}
            customerEmail={ticketCust?.email || ""}
            customerPhone={ticketCust?.phone || ""}
            customerAddress={ticketCust?.address || ""}
            title={`Servis / Arıza Ödemesi #${shortId} (${paytrTicketModal.deviceType})`}
            description={`${paytrTicketModal.customerName} - ${paytrTicketModal.deviceType} arıza / servis tahsilatı`}
            amount={Number(paytrTicketModal.totalCost || 0)}
            allowEditAmount={true}
            basket={(() => {
              const taxMult = 1 + (Number(paytrTicketModal.taxRate ?? 20) / 100);
              const items = [
                ...(paytrTicketModal.materialsUsed || []).map((m) => ({
                  name: m.productName || "Servis Malzemesi",
                  price: Number((Number(m.unitPrice || 0) * taxMult).toFixed(2)),
                  quantity: Math.max(1, Number(m.quantity || 1)),
                })),
                ...(Number(paytrTicketModal.laborFee || 0) > 0
                  ? [{ name: "İşçilik / Servis Ücreti", price: Number((Number(paytrTicketModal.laborFee) * taxMult).toFixed(2)), quantity: 1 }]
                  : []),
              ];
              return items.length > 0
                ? items
                : [{ name: `Servis / Arıza #${shortId}`, price: Number(paytrTicketModal.totalCost || 0), quantity: 1 }];
            })()}
            onPaymentSuccess={(info) => {
              setIsPaid(true);
              const noteLine = `[PayTR Ödeme Alındı: ${info.amount.toFixed(2)} TL - ${info.merchantOid}]`;
              const updatedTickets = serviceTickets.map((t) =>
                t.id === paytrTicketModal.id
                  ? {
                      ...t,
                      resolutionNotes: t.resolutionNotes?.includes(info.merchantOid)
                        ? t.resolutionNotes
                        : `${t.resolutionNotes ? `${t.resolutionNotes}\n` : ""}${noteLine}`,
                    }
                  : t
              );
              store.setServiceTickets(updatedTickets);
              if (selectedTicket?.id === paytrTicketModal.id) {
                setSelectedTicket({
                  ...selectedTicket,
                  resolutionNotes: selectedTicket.resolutionNotes?.includes(info.merchantOid)
                    ? selectedTicket.resolutionNotes
                    : `${selectedTicket.resolutionNotes ? `${selectedTicket.resolutionNotes}\n` : ""}${noteLine}`,
                });
              }
            }}
          />
        );
      })()}
    </div>
  );
};
