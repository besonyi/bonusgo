export interface SmsProvider {
  send(phone: string, text: string): Promise<void>;
}

export interface AdminAlerter {
  alert(message: string): Promise<void>;
}
